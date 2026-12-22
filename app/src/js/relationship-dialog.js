// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Relationship choices and policies load from selected occurrences. Save remains unavailable. */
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
        const initialSource = isEndpoint(selected) ? selected : host.containingAnchor(snapshot);
        const state = {
            tab: "myself", source: isEndpoint(initialSource) ? initialSource : null,
            catalog: null, targets: new Map(), myselfDrafts: new Map(), pairDrafts: new Map(),
            dirtyMyself: new Set(), dirtyPairs: new Set(),
            showRelationships: { source: true, target: true }
        };
        let view = { myself: null, another: null };
        const controller = new AbortController();
        const signal = controller.signal;
        host.setOpener(opener);
        host.setController(controller);
        const sourceExpansion = host.createTreeExpansion(rows);
        const targetExpansion = host.createTreeExpansion(rows);
        const policyMenus = [];
        const policyRoots = { myself: [], another: [] };
        const flags = {};
        const radios = {};

        const dialog = element("dialog", "member-add-dialog member-relationship-dialog");
        dialog.dataset.relationshipTab = state.tab;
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
            const header = element("div", "member-relationship-tree-header");
            const caption = element("p", "member-relationship-column-label", label);
            const toggle = element("button", "member-relationship-tree-visibility", "Hide relationships");
            toggle.type = "button";
            toggle.setAttribute("aria-pressed", "true");
            const tree = element("div", "member-add-dialog-tree member-relationship-tree");
            tree.id = "member-relationship-tree-" + side;
            toggle.setAttribute("aria-controls", tree.id);
            toggle.addEventListener("click", () => dispatch({ type: "relationshipVisibility", side }), { signal });
            tree.setAttribute("role", "group");
            tree.setAttribute("aria-label", label);
            header.append(caption, toggle);
            column.append(header, tree);
            return { column, tree, toggle };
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
            button.addEventListener("click", function () { dispatch({ type: "tab", tab }); }, { signal });
            button.addEventListener("keydown", function (event) {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const next = event.key === "Home" ? "myself" : event.key === "End" ? "another" : tab === "myself" ? "another" : "myself";
                dispatch({ type: "tab", tab: next });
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
            input.addEventListener("change", function () {
                dispatch({ type: "flag", key: item[0], value: input.checked });
            }, { signal });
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
                if (input.checked) dispatch({ type: "relationship", value: input.value });
            }, { signal });
            radios[item[0]] = input;
            label.append(input, element("span", "", item[1]));
            if (item[0] === "friend") friendChoice = label;
            anotherChoices.appendChild(label);
        }
        panels.another.appendChild(anotherChoices);

        for (const tab of ["myself", "another"]) {
            const policies = element("div", "member-relationship-policies");
            for (const kind of ["visibility", "permission"]) {
                const label = kind === "visibility" ? "Visible to:" : "Permissions:";
                const field = element("div", "member-add-dialog-policy-field");
                const caption = element("span", "member-add-dialog-label", label);
                const menu = host.createPolicyDropdown({
                    label: label,
                    choices: host.policyChoices(kind, tab === "myself"),
                    getValue: function () { return view[tab] ? view[tab][kind] : ""; },
                    setValue: function (value) { dispatch({ type: "policy", tab, key: kind, value }); }
                });
                menu.root.setAttribute("data-relationship-policy", tab + "-" + kind);
                policyMenus.push(menu);
                policyRoots[tab].push(menu.root);
                field.append(caption, menu.root);
                policies.appendChild(field);
            }
            panels[tab].appendChild(policies);
        }
        center.append(tabs, sectionLabel, panelHost);
        layout.append(left.column, center, right.column);

        const preview = element("p", "member-relationship-preview");
        preview.setAttribute("aria-live", "polite");
        const actions = element("div", "member-add-dialog-actions");
        const unsaved = element("span", "member-card-unsaved-indicator", "Unsaved changes");
        unsaved.setAttribute("role", "status");
        unsaved.setAttribute("aria-hidden", "true");
        const saveButton = element("button", "member-add-dialog-save", "Save");
        saveButton.type = "submit";
        saveButton.disabled = true;
        saveButton.title = "Saving is not available yet.";
        const cancelButton = element("button", "member-add-dialog-cancel", "Cancel");
        cancelButton.type = "button";
        actions.append(unsaved, cancelButton, saveButton);
        const status = element("p", "member-add-dialog-status", "Layout preview only. Saving is not available yet.");
        status.setAttribute("role", "status");
        form.append(heading, layout, preview, actions, status);
        dialog.appendChild(form);

        function current() {
            return !signal.aborted && (!accountId || host.currentAccountId() === accountId);
        }
        function occurrenceKey(endpoint) {
            return [endpoint.objectType, endpoint.objectId, endpoint.anchorObjectType,
                endpoint.anchorObjectId, endpoint.branch].map(value => String(value).toLowerCase()).join("|");
        }
        function relationshipBranch(anchor) {
            const chain = [];
            const seen = new Set();
            let current = anchor;
            while (current && chain.length < 32) {
                if (current.pathKey) {
                    if (seen.has(current.pathKey)) break;
                    seen.add(current.pathKey);
                }
                const id = current.objectId ? String(current.objectId) : "";
                if (current.header !== true && id && id.toLowerCase() !== "00000000-0000-0000-0000-000000000000" &&
                    ["system", "group", "place"].includes(current.objectType)) {
                    chain.push(String(current.objectType) + ":" + id);
                }
                if (!current.parentPathKey) break;
                current = rows.find(item => item.pathKey === current.parentPathKey) || null;
            }
            return chain.join(",");
        }
        function relationshipEndpoint(row) {
            let anchor = row;
            const seen = new Set();
            while (anchor && (!isEndpoint(anchor) || anchor.objectType === "member")) {
                if (!anchor.pathKey || seen.has(anchor.pathKey)) throw new Error("The selected branch is not valid.");
                seen.add(anchor.pathKey);
                anchor = rows.find(item => item.pathKey === anchor.parentPathKey);
            }
            if (!anchor) throw new Error("The selected anchor context is unavailable.");
            const branch = relationshipBranch(anchor);
            if (!branch) throw new Error("The selected branch is not valid.");
            return {
                objectType: row.objectType, objectId: row.objectId,
                anchorObjectType: anchor.objectType, anchorObjectId: anchor.objectId, branch: branch
            };
        }
        function dialogOccurrences() {
            const occurrences = [];
            const seen = new Set();
            for (const row of rows) {
                if (!isEndpoint(row)) continue;
                const endpoint = relationshipEndpoint(row);
                const key = occurrenceKey(endpoint);
                if (seen.has(key)) continue;
                seen.add(key);
                occurrences.push(endpoint);
            }
            return occurrences;
        }

        // The catalog contains only occurrences authorized by the dialog read. The server
        // identifies each directional relationship by its source and target objects, and
        // returns the first readable target occurrence for that relationship.
        const rowByPath = new Map(rows.map(row => [row.pathKey, row]));
        const relationshipTypes = ["none", "friend", "sibling", "associated", "related"];
        function compatible(source, target) {
            return isEndpoint(source) && isEndpoint(target) && objectKey(source) !== objectKey(target) &&
                (source.objectType === "member") === (target.objectType === "member");
        }
        function decodePolicy(policy, allowUnset) {
            if (!policy || !["inherit", "unset", "explicit"].includes(policy.visibilityMode) ||
                !["inherit", "unset", "explicit"].includes(policy.permissionMode) ||
                (policy.visibilityMode === "explicit" ? ![1, 2, 3].includes(policy.visibilityTypeId) : policy.visibilityTypeId != null) ||
                (policy.permissionMode === "explicit" ? !["viewer", "editor", "manager", "owner"].includes(policy.permissionCode) : policy.permissionCode != null)) {
                throw new Error("The API returned invalid relationship policies.");
            }
            if (!allowUnset && (policy.visibilityMode === "unset" || policy.permissionMode === "unset")) {
                throw new Error("This relationship has an unset policy in the database. No replacement value was selected.");
            }
            return {
                visibility: policy.visibilityMode === "explicit" ? String(policy.visibilityTypeId) : policy.visibilityMode === "unset" ? "" : "inherit",
                permission: policy.permissionMode === "explicit" ? policy.permissionCode : policy.permissionMode === "unset" ? "" : "inherit"
            };
        }
        function buildCatalog(selection) {
            if (!selection || !Array.isArray(selection.sources) || !selection.newRelationshipPolicy ||
                !Array.isArray(selection.relationshipRows)) {
                throw new Error("The API returned an invalid relationship dialog selection.");
            }
            const rowsByOccurrence = new Map();
            for (const row of rows.filter(isEndpoint)) {
                const key = occurrenceKey(relationshipEndpoint(row));
                if (!rowsByOccurrence.has(key)) rowsByOccurrence.set(key, []);
                rowsByOccurrence.get(key).push(row);
            }
            const entries = new Map();
            for (const item of selection.sources) {
                const matches = item && item.source && rowsByOccurrence.get(occurrenceKey(item.source));
                const myself = item && item.myself;
                if (!matches || !myself || myself.objectType !== item.source.objectType ||
                    String(myself.objectId).toLowerCase() !== String(item.source.objectId).toLowerCase() ||
                    [myself.isEvolving, myself.isUnknown, myself.isArchived].some(value => typeof value !== "boolean") ||
                    !Array.isArray(item.outgoing)) {
                    throw new Error("The API returned an invalid source selection.");
                }
                const entry = {
                    row: matches[0], name: myself.objectName, original: item.outgoing, outgoing: new Map(),
                    myself: { evolving: myself.isEvolving, unknown: myself.isUnknown, archived: myself.isArchived,
                        ...decodePolicy(myself.policy, true) }
                };
                for (const row of matches) entries.set(row.pathKey, entry);
            }
            const pairByRelationshipId = new Map();
            for (const entry of new Set(entries.values())) {
                for (const item of entry.original) {
                    const matches = item && item.target && rowsByOccurrence.get(occurrenceKey(item.target));
                    const row = matches && matches.find(candidate => entries.has(candidate.pathKey));
                    if (!row || !compatible(entry.row, row) || !item.anchorRelationshipId ||
                        !relationshipTypes.slice(1).includes(item.relationshipTypeCode) ||
                        (item.relationshipTypeCode === "friend" && entry.row.objectType !== "member")) {
                        throw new Error("The API returned an invalid outgoing relationship.");
                    }
                    const key = objectKey(row);
                    if (entry.outgoing.has(key)) throw new Error("The API returned duplicate outgoing relationships.");
                    entry.outgoing.set(key, { row, type: item.relationshipTypeCode, policy: item.policy });
                    pairByRelationshipId.set(String(item.anchorRelationshipId).toLowerCase(), pairKey(entry.row, row));
                }
                delete entry.original;
            }
            const readableObjects = new Set(Array.from(entries.values(), entry => objectKey(entry.row)));
            const relationshipRows = new Map();
            for (const row of selection.relationshipRows) {
                const key = objectKey(row);
                const otherKey = row && row.otherObjectId != null
                    ? objectKey({ objectType: row.otherObjectType, objectId: row.otherObjectId }) : "";
                if (!readableObjects.has(key) || (row.otherObjectId != null && !readableObjects.has(otherKey)) ||
                    typeof row.labelText !== "string" || !Number.isSafeInteger(row.relationshipRowRank) || row.relationshipRowRank < 1) {
                    throw new Error("The API returned an invalid relationship tree row.");
                }
                if (!relationshipRows.has(key)) relationshipRows.set(key, []);
                relationshipRows.get(key).push(row);
            }
            relationshipRows.forEach(items => items.sort((a, b) => a.relationshipRowRank - b.relationshipRowRank));
            return { entries, relationshipRows, pairByRelationshipId, newRelationshipPolicy: selection.newRelationshipPolicy };
        }
        function readable(row) {
            return Boolean(isEndpoint(row) && state.catalog && state.catalog.entries.has(row.pathKey));
        }
        function targetAllowed(row) {
            return state.tab === "another" && readable(state.source) && readable(row) && compatible(state.source, row);
        }
        function pairKey(source, target) { return objectKey(source) + "\n" + objectKey(target); }
        function relationshipRowPairKey(row) {
            const other = { objectType: row.otherObjectType, objectId: row.otherObjectId };
            if (!isEndpoint(row) || !isEndpoint(other)) return "";
            // Both directional rows refer to the same stored relationship identity.
            if (row.anchorRelationshipId) {
                const key = state.catalog.pairByRelationshipId.get(String(row.anchorRelationshipId).toLowerCase());
                if (key) return key;
            }
            if (typeof row.isIncoming !== "boolean") return "";
            return row.isIncoming ? pairKey(other, row) : pairKey(row, other);
        }
        function dirtyEndpointKeys() {
            const keys = new Set(state.dirtyMyself);
            for (const pair of state.dirtyPairs) {
                for (const key of pair.split("\n")) keys.add(key);
            }
            return keys;
        }
        function stageMyself(key, baseline, draft) {
            state.myselfDrafts.set(key, draft);
            const dirty = ["evolving", "unknown", "archived", "visibility", "permission"]
                .some(field => draft[field] !== baseline[field]);
            if (dirty) state.dirtyMyself.add(key);
            else state.dirtyMyself.delete(key);
        }
        function stagePair(key, baseline, draft) {
            state.pairDrafts.set(key, draft);
            // An absent relationship has no saved policies. Retain its draft choices
            // for subsequent edits, but count a change only when a relationship exists.
            const dirty = draft.type !== baseline.type || (draft.type !== "none" &&
                (draft.visibility !== baseline.visibility || draft.permission !== baseline.permission));
            if (dirty) state.dirtyPairs.add(key);
            else state.dirtyPairs.delete(key);
        }
        function deriveView() {
            const source = state.source;
            const entry = readable(source) ? state.catalog.entries.get(source.pathKey) : null;
            const outgoing = entry ? Array.from(entry.outgoing.values()) : [];
            const defaultTarget = outgoing.length === 1 ? outgoing[0].row : null;
            const target = entry && state.targets.has(source.pathKey) ? rowByPath.get(state.targets.get(source.pathKey)) : defaultTarget;
            const selectedTarget = readable(target) && compatible(source, target) ? target : null;
            const myselfBase = entry ? entry.myself : null;
            const myself = myselfBase && (state.myselfDrafts.get(objectKey(source)) || myselfBase);
            let anotherBase = null;
            let another = null;
            let error = "";
            if (selectedTarget) {
                const existing = entry.outgoing.get(objectKey(selectedTarget));
                try {
                    anotherBase = { type: existing ? existing.type : "none",
                        ...decodePolicy(existing ? existing.policy : state.catalog.newRelationshipPolicy, false) };
                    another = state.pairDrafts.get(pairKey(source, selectedTarget)) || anotherBase;
                } catch (failure) { error = failure.message; }
            }
            return { source, target: selectedTarget, defaultTarget, outgoing, myselfBase, myself, anotherBase, another, error };
        }
        function closeMenus() { policyMenus.forEach(menu => menu.close()); }
        function expandPath(row, expansion) {
            let changed = false;
            const seen = new Set();
            while (row && row.parentPathKey && !seen.has(row.parentPathKey)) {
                seen.add(row.parentPathKey);
                if (expansion.structureOpen[row.parentPathKey] !== true) {
                    expansion.structureOpen[row.parentPathKey] = true;
                    changed = true;
                }
                row = rowByPath.get(row.parentPathKey);
            }
            return changed;
        }

        // All interaction events update the model, derive a complete view, and render once.
        function dispatch(action) {
            if (!current()) { if (!signal.aborted) host.closeDialog(); return; }
            if (!state.catalog) return;
            const before = view;
            let rebuildSource = false;
            let rebuildTarget = false;
            switch (action.type) {
                case "tab":
                    if (!["myself", "another"].includes(action.tab)) return;
                    closeMenus();
                    state.tab = action.tab;
                    break;
                case "source":
                    if (!readable(action.row)) return;
                    closeMenus();
                    state.source = action.row;
                    break;
                case "target":
                    if (!targetAllowed(action.row)) return;
                    closeMenus();
                    state.targets.set(state.source.pathKey, action.row.pathKey);
                    break;
                case "flag":
                    if (state.tab !== "myself" || !before.myself || !Object.hasOwn(flags, action.key)) return;
                    stageMyself(objectKey(state.source), before.myselfBase, { ...before.myself, [action.key]: Boolean(action.value) });
                    break;
                case "relationship":
                    if (state.tab !== "another" || !before.another || !relationshipTypes.includes(action.value) ||
                        (action.value === "friend" && state.source.objectType !== "member")) return;
                    stagePair(pairKey(state.source, before.target), before.anotherBase, { ...before.another, type: action.value });
                    break;
                case "policy": {
                    if (action.tab !== state.tab || !["visibility", "permission"].includes(action.key)) return;
                    const choices = host.policyChoices(action.key, action.tab === "myself");
                    if (!choices.some(choice => choice.id === action.value && !choice.disabled)) return;
                    if (action.tab === "myself" && before.myself) {
                        stageMyself(objectKey(state.source), before.myselfBase, { ...before.myself, [action.key]: action.value });
                    } else if (action.tab === "another" && before.another && before.another.type !== "none") {
                        stagePair(pairKey(state.source, before.target), before.anotherBase, { ...before.another, [action.key]: action.value });
                    } else return;
                    break;
                }
                case "tree":
                    rebuildSource = action.side === "source";
                    rebuildTarget = action.side === "target";
                    break;
                case "relationshipVisibility":
                    if (!["source", "target"].includes(action.side)) return;
                    state.showRelationships[action.side] = !state.showRelationships[action.side];
                    rebuildSource = action.side === "source";
                    rebuildTarget = action.side === "target";
                    break;
                default: return;
            }
            view = deriveView();
            if (action.type !== "tree" && state.tab === "another" &&
                (before.target !== view.target || action.type === "tab")) {
                rebuildTarget = expandPath(view.target, targetExpansion) || rebuildTarget;
            }
            render(rebuildSource, rebuildTarget);
        }

        function treeNodeText(row) {
            if (!isEndpoint(row)) return row && row.nodeLabel || "";
            const entry = state.catalog.entries.get(row.pathKey);
            const types = { system: "System", group: "Group", place: "Place", member: "Member" };
            const type = row.objectType === "system" && String(row.nodeLabel || "").startsWith("Child System: ")
                ? "Child System" : types[row.objectType];
            // Use the read's object name, never parse the aggregated relationship suffix.
            return type + ": " + (entry && entry.name || row.anchorName || "(unavailable)");
        }
        function updateTree(tree, side, rebuild, dirtyEndpoints) {
            const sourceSide = side === "source";
            const toggle = sourceSide ? left.toggle : right.toggle;
            const showRelationships = state.showRelationships[side];
            toggle.textContent = showRelationships ? "Hide relationships" : "Show relationships";
            toggle.setAttribute("aria-pressed", String(showRelationships));
            const selectedRow = sourceSide ? view.source : state.tab === "another" ? view.target : null;
            const selectable = sourceSide ? readable : targetAllowed;
            if (rebuild) {
                host.renderDialogTree(tree, rows, sourceSide ? sourceExpansion : targetExpansion, {
                    inlineMembers: true,
                    selectedPathKey: selectedRow ? selectedRow.pathKey : "",
                    canSelect: selectable,
                    onSelect: row => dispatch({ type: side, row }),
                    onChange: () => dispatch({ type: "tree", side }),
                    nodeText: treeNodeText,
                    nodeTitle: treeNodeText,
                    relationshipRowKey: relationshipRowPairKey,
                    relationshipRows: row => showRelationships && readable(row)
                        ? state.catalog.relationshipRows.get(objectKey(row)) || [] : []
                });
            }
            tree.inert = !sourceSide && state.tab !== "another";
            tree.querySelectorAll(".member-system-node-button").forEach(button => {
                const row = rowByPath.get(button.dataset.pathKey);
                const active = Boolean(selectedRow && selectedRow.pathKey === button.dataset.pathKey);
                const enabled = selectable(row);
                button.classList.toggle("is-active", active);
                if (active) button.setAttribute("aria-current", "true");
                else button.removeAttribute("aria-current");
                button.disabled = !enabled;
                button.setAttribute("aria-disabled", String(!enabled));
                button.classList.toggle("is-not-destination", !enabled);
                button.classList.toggle("is-relationship-unavailable", !enabled);
                button.classList.toggle("is-relationship-dirty", dirtyEndpoints.has(objectKey(row)));
                button.title = treeNodeText(row) + (enabled ? "" : ". This occurrence cannot be selected.");
                if (button.parentElement) button.parentElement.title = button.title;
            });
            tree.querySelectorAll(".member-relationship-tree-line").forEach(detail => {
                detail.classList.toggle("is-relationship-dirty", state.dirtyPairs.has(detail.dataset.relationshipPairKey));
            });
        }
        function render(rebuildSource, rebuildTarget) {
            const { source, target, myself, another, outgoing, error } = view;
            const hasUnsavedChanges = state.dirtyMyself.size > 0 || state.dirtyPairs.size > 0;
            unsaved.classList.toggle("is-visible", hasUnsavedChanges);
            unsaved.setAttribute("aria-hidden", String(!hasUnsavedChanges));
            const myselfTab = state.tab === "myself";
            dialog.dataset.relationshipTab = state.tab;
            for (const tab of ["myself", "another"]) {
                const active = state.tab === tab;
                panels[tab].hidden = !active;
                tabButtons[tab].classList.toggle("is-active", active);
                tabButtons[tab].setAttribute("aria-selected", String(active));
                tabButtons[tab].tabIndex = active ? 0 : -1;
            }
            const checked = Object.keys(flags).filter(key => myself && myself[key]);
            title.textContent = myselfTab
                ? "Add Relationship to:" + (source ? " " + endpointContext(source) : "") + (checked.length ? " (" + checked.join(",") + ")" : "")
                : "Add Relationship between" + (source ? " " + endpointContext(source) : "") +
                    (another && target ? " (" + another.type + "->" + endpointName(target) + ")" : "");
            sectionLabel.textContent = !myselfTab ? "What kind of relationship?" : source && source.objectType === "member" ? "About this member" : "About this anchor";
            for (const [key, input] of Object.entries(flags)) {
                input.checked = Boolean(myself && myself[key]);
                input.disabled = !myself;
            }
            friendChoice.hidden = !source || source.objectType !== "member";
            for (const [key, input] of Object.entries(radios)) {
                input.checked = Boolean(another && another.type === key);
                input.disabled = !another || (key === "friend" && friendChoice.hidden);
            }
            policyMenus.forEach(menu => menu.refresh());
            for (const tab of ["myself", "another"]) {
                const value = view[tab];
                const enabled = Boolean(value && (tab === "myself" || value.type !== "none"));
                policyRoots[tab].forEach(root => {
                    root.inert = !enabled;
                    root.setAttribute("aria-disabled", String(!enabled));
                    root.querySelectorAll("button").forEach(button => { button.disabled = !enabled; });
                    if (!value) {
                        const message = tab === "myself" ? "Select a source" : error ? "Unavailable" : "Select a target";
                        root.querySelectorAll(".member-policy-value").forEach(node => { node.textContent = message; });
                        root.querySelectorAll("button").forEach(button => { button.setAttribute("aria-label", message); });
                    }
                });
            }
            const dirtyEndpoints = dirtyEndpointKeys();
            updateTree(left.tree, "source", rebuildSource, dirtyEndpoints);
            updateTree(right.tree, "target", rebuildTarget, dirtyEndpoints);
            preview.hidden = myselfTab;
            preview.textContent = another && another.type !== "none" && target
                ? endpointName(source) + " (" + another.type[0].toUpperCase() + another.type.slice(1) + " -> " + endpointName(target) + ")" : "";
            status.textContent = myselfTab ? (myself ? "Myself choices loaded. Saving is not available yet." : "Select an anchor or Member to load Myself choices.")
                : error ? "Could not load relationship. " + error
                : another ? "Relationship loaded. Saving is not available yet."
                : !source ? "Select a source and target to load their relationship."
                : outgoing.length ? outgoing.map(item => item.type + " -> " + endpointContext(item.row)).join("; ") + ". Select a target."
                : "No outgoing relationship. Select a target to add one.";
        }

        closeButton.addEventListener("click", () => host.closeDialog(), { signal });
        cancelButton.addEventListener("click", () => host.closeDialog(), { signal });
        dialog.addEventListener("cancel", event => { event.preventDefault(); host.closeDialog(); }, { signal });
        form.addEventListener("submit", event => event.preventDefault(), { signal });
        signal.addEventListener("abort", closeMenus, { once: true });
        void openWhenReady();

        async function openWhenReady() {
            try {
                const api = window.PluralBridge.apiClient;
                if (!api || typeof api.readRelationshipDialog !== "function") throw new Error("The API client is unavailable.");
                const payload = await api.readRelationshipDialog({ occurrences: dialogOccurrences() }, signal);
                if (!current()) { if (!signal.aborted) host.closeDialog(); return; }
                state.catalog = buildCatalog(payload && payload.selection);
                if (state.source && !readable(state.source)) throw new Error("The selected source is unavailable.");
                view = deriveView();
                expandPath(view.source, sourceExpansion);
                expandPath(view.target, targetExpansion);
                document.body.appendChild(dialog);
                render(true, true);
                dialog.showModal();
                tabButtons.myself.focus();
            } catch (error) {
                if (signal.aborted) return;
                const report = current();
                host.closeDialog();
                if (report) window.alert("Could not open Add Relationship. " + (error && error.message ? error.message : "The relationship could not be loaded."));
            }
        }
    }
    return { present: present };
})();
