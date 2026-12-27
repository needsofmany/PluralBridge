// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Relationship Editor: choices and policies load from selected occurrences and changes save as a batch. */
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

    // The scoped definition API exposes FieldName, not RelationshipTypeCode.
    // Map the agreed global names to the existing wire codes. Unknown, private
    // or incomplete catalogs cannot be used to open an editable dialog.
    const expectedRelationshipCodes = {
        1: ["evolving", "unknown", "archived"],
        2: ["none", "friend", "sibling", "associated", "related"]
    };
    function decodeRelationshipDefinitions(response, type) {
        const expected = expectedRelationshipCodes[type];
        const unavailable = () => new Error("Global relationship definitions are unavailable or invalid.");
        if (!response || !Array.isArray(response.customFields) ||
            response.count !== response.customFields.length ||
            response.customFields.length !== expected.length) throw unavailable();
        const seen = new Set(), identities = new Set();
        const choices = response.customFields.map(field => {
            if (!field || field.customFieldTypeCode !== type ||
                field.accountId !== null || field.objectId !== null || field.objectType !== null ||
                typeof field.fieldName !== "string" || !Number.isSafeInteger(field.rank) ||
                typeof field.customFieldId !== "string" ||
                !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(field.customFieldId) ||
                field.customFieldId === "00000000-0000-0000-0000-000000000000") throw unavailable();
            const code = field.fieldName.trim().toLowerCase();
            const id = field.customFieldId.toLowerCase();
            if (!expected.includes(code) || seen.has(code) || identities.has(id)) throw unavailable();
            seen.add(code);
            identities.add(id);
            return { code, label: field.fieldName, rank: field.rank, id };
        });
        return choices.sort((a, b) => a.rank - b.rank || a.code.localeCompare(b.code));
    }
    async function loadRelationshipDefinitions(api, signal) {
        const [myselfResponse, otherResponse] = await Promise.all([
            api.fetchJson("/api/me/custom-fields?customFieldTypeCode=1", { signal }),
            api.fetchJson("/api/me/custom-fields?customFieldTypeCode=2", { signal })
        ]);
        const myself = decodeRelationshipDefinitions(myselfResponse, 1);
        const other = decodeRelationshipDefinitions(otherResponse, 2);
        if (new Set([...myself, ...other].map(choice => choice.id)).size !== myself.length + other.length)
            throw new Error("Global relationship definitions contain duplicate identities.");
        return { myself, other };
    }

    function present(host, opener, sourcePathKey) {
        const snapshot = host.readMapSnapshot();
        const rows = snapshot.rows || [];
        const accountId = snapshot.accountId || host.currentAccountId();
        const initialPathKey = sourcePathKey || snapshot.selectedMemberPathKey || snapshot.selectedPathKey;
        const selected = rows.find(row => row.pathKey === initialPathKey);
        // A context-menu request must open for that occurrence, never silently fall back to another.
        if (sourcePathKey && !isEndpoint(selected)) {
            window.alert("The selected relationship source is no longer available. Reload the map.");
            return;
        }
        const initialSource = isEndpoint(selected) ? selected : host.containingAnchor(snapshot);
        const state = {
            tab: "myself", source: isEndpoint(initialSource) ? initialSource : null,
            catalog: null, targets: new Map(), myselfDrafts: new Map(), pairDrafts: new Map(),
            dirtyMyself: new Set(), dirtyPairs: new Set(),
            myselfOccurrences: new Map(), pairOccurrences: new Map(),
            saving: false, saveUncertain: false, saveError: "" ,
            changesExpanded: false,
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
        let relationshipTypes = [];
        let relationshipNames = new Map();

        const dialog = element("dialog", "member-add-dialog member-relationship-dialog");
        dialog.dataset.relationshipTab = state.tab;
        dialog.setAttribute("aria-labelledby", "member-relationship-title");
        host.setDialog(dialog);
        const form = element("form", "member-add-dialog-form");
        const heading = element("div", "member-add-dialog-heading");
        const title = element("h2", "member-add-dialog-title");
        title.id = "member-relationship-title";
        const closeButton = element("button", "member-add-dialog-close");
        closeButton.type = "button";
        closeButton.setAttribute("aria-label", "Close");
        const closeIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        closeIcon.setAttribute("viewBox", "0 0 16 16");
        closeIcon.setAttribute("width", "14");
        closeIcon.setAttribute("height", "14");
        closeIcon.setAttribute("aria-hidden", "true");
        closeIcon.setAttribute("focusable", "false");
        closeIcon.setAttribute("fill", "none");
        closeIcon.setAttribute("stroke", "currentColor");
        closeIcon.setAttribute("stroke-width", "1.7");
        closeIcon.setAttribute("stroke-linecap", "round");
        const closePath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        closePath.setAttribute("d", "M3 3l10 10M13 3L3 13");
        closeIcon.appendChild(closePath);
        closeButton.appendChild(closeIcon);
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
        panels.myself.appendChild(myselfChoices);
        const anotherChoices = choiceBox("What kind of relationship?");
        panels.another.appendChild(anotherChoices);
        let friendChoice;
        function populateRelationshipChoices(definitions) {
            relationshipTypes = definitions.other.map(choice => choice.code);
            relationshipNames = new Map([...definitions.myself, ...definitions.other]
                .map(choice => [choice.code, choice.label]));
            for (const choice of definitions.myself) {
                const label = element("label", "member-relationship-choice");
                const input = element("input");
                input.type = "checkbox";
                input.name = choice.code;
                flags[choice.code] = input;
                input.addEventListener("change", function () {
                    dispatch({ type: "flag", key: choice.code, value: input.checked });
                }, { signal });
                label.append(input, element("span", "", choice.label));
                myselfChoices.appendChild(label);
            }
            for (const choice of definitions.other) {
                const label = element("label", "member-relationship-choice");
                const input = element("input");
                input.type = "radio";
                input.name = "relationshipType";
                input.value = choice.code;
                input.addEventListener("change", function () {
                    if (input.checked) dispatch({ type: "relationship", value: input.value });
                }, { signal });
                radios[choice.code] = input;
                label.append(input, element("span", "", choice.label));
                if (choice.code === "friend") friendChoice = label;
                anotherChoices.appendChild(label);
            }
        }

        for (const tab of ["myself", "another"]) {
            const policies = element("div", "member-relationship-policies");
            for (const kind of ["visibility", "permission"]) {
                const label = kind === "visibility" ? "Visible to:" : "Permissions:";
                const field = element("div", "member-add-dialog-policy-field");
                const caption = element("span", "member-add-dialog-label", label);
                const menu = host.createPolicyDropdown({
                    label: label,
                    choices: host.policyChoices(kind, tab === "myself"),
                    definitionName: kind === "visibility" ? "visibility" : "permissions",
                    loadChoices: kind === "visibility"
                        ? () => window.PluralBridge.policyDropdown.loadVisibilityChoices(state.source, tab === "myself", null, signal)
                        : () => window.PluralBridge.policyDropdown.loadPermissionChoices(state.source, tab === "myself", signal),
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

        const footer = element("div", "member-relationship-footer");
        const changes = element("section", "member-relationship-changes");
        changes.hidden = true;
        const changesHeading = element("p", "member-relationship-changes-heading", "Changes:");
        changesHeading.id = "member-relationship-changes-heading";
        changes.setAttribute("aria-labelledby", changesHeading.id);
        const changesScroll = element("div", "member-relationship-changes-scroll");
        const changesTable = element("table", "member-relationship-changes-table");
        changesTable.id = "member-relationship-changes-table";
        changesTable.setAttribute("aria-labelledby", changesHeading.id);
        const changesHead = element("thead");
        const headings = element("tr");
        for (const label of ["Original", "Proposed"]) {
            const cell = element("th", "", label);
            cell.setAttribute("scope", "col");
            headings.appendChild(cell);
        }
        changesHead.appendChild(headings);
        const changesBody = element("tbody");
        changesTable.append(changesHead, changesBody);
        changesScroll.appendChild(changesTable);
        const changesToggle = element("button", "member-relationship-changes-toggle", "More \u25be");
        changesToggle.type = "button";
        changesToggle.hidden = true;
        changesToggle.setAttribute("aria-controls", changesTable.id);
        changesToggle.setAttribute("aria-expanded", "false");
        changesToggle.addEventListener("click", () => {
            if (!current() || state.saving) return;
            state.changesExpanded = !state.changesExpanded;
            renderChanges();
        }, { signal });
        changes.append(changesHeading, changesScroll, changesToggle);
        const actions = element("div", "member-add-dialog-actions");
        const unsaved = element("span", "member-card-unsaved-indicator", "Unsaved changes");
        unsaved.setAttribute("role", "status");
        unsaved.setAttribute("aria-hidden", "true");
        const saveButton = element("button", "member-add-dialog-save", "Save");
        saveButton.type = "submit";
        saveButton.disabled = true;
        const cancelButton = element("button", "member-add-dialog-cancel", "Cancel");
        cancelButton.type = "button";
        actions.append(unsaved, cancelButton, saveButton);
        footer.append(changes, actions);
        const status = element("p", "member-add-dialog-status", "Loading relationships.");
        status.setAttribute("role", "status");
        form.append(heading, layout, footer, status);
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
                        (item.relationshipTypeCode === "none" || !relationshipTypes.includes(item.relationshipTypeCode)) ||
                        (item.relationshipTypeCode === "friend" && entry.row.objectType !== "member")) {
                        throw new Error("The API returned an invalid outgoing relationship.");
                    }
                    const key = objectKey(row);
                    if (entry.outgoing.has(key)) throw new Error("The API returned duplicate outgoing relationships.");
                    entry.outgoing.set(key, { row, type: item.relationshipTypeCode, policy: item.policy, anchorRelationshipId: item.anchorRelationshipId });
                    pairByRelationshipId.set(String(item.anchorRelationshipId).toLowerCase(), pairKey(entry.row, row));
                }
                delete entry.original;
            }
            const objectEntries = new Map(Array.from(entries.values(), entry => [objectKey(entry.row), entry]));
            const readableObjects = new Set(objectEntries.keys());
            const relationshipRows = new Map();
            const fieldNames = new Map();
            for (const row of selection.relationshipRows) {
                const key = objectKey(row);
                const otherKey = row && row.otherObjectId != null
                    ? objectKey({ objectType: row.otherObjectType, objectId: row.otherObjectId }) : "";
                if (!readableObjects.has(key) || (row.otherObjectId != null && !readableObjects.has(otherKey)) ||
                    (row.otherObjectId == null ? !Object.hasOwn(flags, row.relationshipTypeCode)
                        : row.relationshipTypeCode === "none" || !relationshipTypes.includes(row.relationshipTypeCode)) ||
                    typeof row.labelText !== "string" || !Number.isSafeInteger(row.relationshipRowRank) || row.relationshipRowRank < 1) {
                    throw new Error("The API returned an invalid relationship tree row.");
                }
                if (!relationshipRows.has(key)) relationshipRows.set(key, []);
                relationshipRows.get(key).push(row);
                if (row.relationshipTypeCode && row.fieldName && !fieldNames.has(row.relationshipTypeCode)) {
                    fieldNames.set(row.relationshipTypeCode, row.fieldName);
                }
            }
            relationshipRows.forEach(items => items.sort((a, b) => a.relationshipRowRank - b.relationshipRowRank));
            return { entries, objectEntries, relationshipRows, pairByRelationshipId, fieldNames, newRelationshipPolicy: selection.newRelationshipPolicy };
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
        function flagRowKey(key, flag) { return key + "\n@" + flag; }
        function relationshipRowKey(row) {
            return row.otherObjectId == null && Object.hasOwn(flags, row.relationshipTypeCode)
                ? flagRowKey(objectKey(row), row.relationshipTypeCode) : relationshipRowPairKey(row);
        }

        // Project the immutable SQL rows through the staged drafts. A type change
        // replaces the matching statement in each endpoint's list; a new statement
        // is appended and an absent statement is removed. Neither tree owns data.
        function projectRelationshipRows() {
            const catalog = state.catalog;
            const projected = new Map(catalog.relationshipRows);
            const dirtyRows = new Set(state.dirtyPairs);
            const fieldName = type => catalog.fieldNames.get(type) || type;
            function replaceRows(owner, matches, replacement) {
                const current = projected.get(owner) || [];
                const next = [];
                let found = false;
                for (const row of current) {
                    if (!matches(row)) { next.push(row); continue; }
                    if (!found && replacement) next.push(replacement);
                    found = true;
                }
                if (!found && replacement) next.push(replacement);
                projected.set(owner, next);
            }
            function makeRow(owner, other, type, incoming) {
                const name = other ? other.name || endpointName(other.row) : null;
                const field = fieldName(type);
                return { objectType: owner.row.objectType, objectId: owner.row.objectId,
                    otherObjectType: other ? other.row.objectType : null, otherObjectId: other ? other.row.objectId : null,
                    relationshipTypeCode: type, isIncoming: incoming, fieldName: field,
                    labelText: field + (other ? (incoming ? "<-" : "->") + name : "") };
            }
            for (const key of state.dirtyPairs) {
                const [sourceKey, targetKey] = key.split("\n");
                const source = catalog.objectEntries.get(sourceKey), target = catalog.objectEntries.get(targetKey);
                const draft = state.pairDrafts.get(key);
                const baselineType = source.outgoing.get(targetKey)?.type || "none";
                // Policy-only changes retain the exact stored label and rank.
                if (draft.type === baselineType) continue;
                const matches = row => relationshipRowPairKey(row) === key;
                replaceRows(sourceKey, matches, draft.type === "none" ? null : makeRow(source, target, draft.type, false));
                replaceRows(targetKey, matches, draft.type === "none" ? null : makeRow(target, source, draft.type, true));
            }
            for (const key of state.dirtyMyself) {
                const entry = catalog.objectEntries.get(key), draft = state.myselfDrafts.get(key);
                for (const flag of Object.keys(flags)) {
                    if (draft[flag] === entry.myself[flag]) continue;
                    const rowKey = flagRowKey(key, flag);
                    dirtyRows.add(rowKey);
                    replaceRows(key, row => relationshipRowKey(row) === rowKey,
                        draft[flag] ? makeRow(entry, null, flag, false) : null);
                }
            }
            return { projected, dirtyRows };
        }
        function dirtyEndpointKeys() {
            const keys = new Set(state.dirtyMyself);
            for (const pair of state.dirtyPairs) {
                for (const key of pair.split("\n")) keys.add(key);
            }
            return keys;
        }
        function collectChanges() {
            const catalog = state.catalog;
            const result = [];
            const label = value => relationshipNames.get(value);
            const policyLabel = (field, value) => host.policyChoices(field, true).find(choice => choice.id === value)?.label || value;
            function addPolicies(entry, original, proposed) {
                for (const [field, name] of [["visibility", "Visible to"], ["permission", "Permissions"]]) {
                    if (original && proposed && original[field] === proposed[field]) continue;
                    if (original) entry.original.push(name + ": " + policyLabel(field, original[field]));
                    if (proposed) entry.proposed.push(name + ": " + policyLabel(field, proposed[field]));
                }
            }
            for (const key of state.dirtyMyself) {
                const source = catalog.objectEntries.get(key), draft = state.myselfDrafts.get(key);
                const entry = { subject: treeNodeText(source.row), original: [], proposed: [] };
                for (const flag of Object.keys(flags)) {
                    if (source.myself[flag] === draft[flag]) continue;
                    entry.original.push(label(flag) + ": " + (source.myself[flag] ? "Yes" : "No"));
                    entry.proposed.push(label(flag) + ": " + (draft[flag] ? "Yes" : "No"));
                }
                addPolicies(entry, source.myself, draft);
                result.push(entry);
            }
            for (const key of state.dirtyPairs) {
                const [sourceKey, targetKey] = key.split("\n");
                const source = catalog.objectEntries.get(sourceKey), target = catalog.objectEntries.get(targetKey);
                const existing = source.outgoing.get(targetKey), draft = state.pairDrafts.get(key);
                const entry = { subject: treeNodeText(source.row) + " \u2192 " + treeNodeText(target.row),
                    original: ["Relationship: " + label(existing?.type || "none")],
                    proposed: ["Relationship: " + label(draft.type)] };
                addPolicies(entry, existing ? decodePolicy(existing.policy, false) : null, draft.type === "none" ? null : draft);
                result.push(entry);
            }
            return result;
        }
        function renderChanges() {
            const entries = collectChanges();
            const limit = 2;
            if (entries.length <= limit) state.changesExpanded = false;
            changes.hidden = entries.length === 0;
            changesToggle.hidden = entries.length <= limit;
            changesToggle.textContent = state.changesExpanded ? "Less \u25b4" : "More \u25be";
            changesToggle.setAttribute("aria-expanded", String(state.changesExpanded));
            changesScroll.classList.toggle("is-expanded", state.changesExpanded);
            changesBody.replaceChildren();
            for (const entry of state.changesExpanded ? entries : entries.slice(0, limit)) {
                const subjectRow = element("tr", "member-relationship-change-subject-row");
                const subjectCell = element("td", "member-relationship-change-subject", entry.subject);
                subjectCell.colSpan = 2;
                subjectRow.appendChild(subjectCell);
                const row = element("tr", "member-relationship-change-row");
                const original = element("td", "member-relationship-change-original");
                const proposed = element("td", "member-relationship-change-proposed");
                for (const value of entry.original) original.appendChild(element("div", "member-relationship-change-value", value));
                for (const value of entry.proposed) proposed.appendChild(element("div", "member-relationship-change-value", value));
                row.append(original, proposed);
                changesBody.append(subjectRow, row);
            }
        }
        function stageMyself(key, baseline, draft) {
            state.myselfDrafts.set(key, draft);
            const dirty = ["evolving", "unknown", "archived", "visibility", "permission"]
                .some(field => draft[field] !== baseline[field]);
            if (dirty) {
                state.dirtyMyself.add(key);
                state.myselfOccurrences.set(key, relationshipEndpoint(state.source));
            } else {
                state.dirtyMyself.delete(key);
                state.myselfOccurrences.delete(key);
            }
        }
        function stagePair(key, baseline, draft) {
            state.pairDrafts.set(key, draft);
            // An absent relationship has no saved policies. Retain its draft choices
            // for subsequent edits, but count a change only when a relationship exists.
            const dirty = draft.type !== baseline.type || (draft.type !== "none" &&
                (draft.visibility !== baseline.visibility || draft.permission !== baseline.permission));
            if (dirty) {
                state.dirtyPairs.add(key);
                state.pairOccurrences.set(key, { source: relationshipEndpoint(state.source), target: relationshipEndpoint(view.target) });
            } else {
                state.dirtyPairs.delete(key);
                state.pairOccurrences.delete(key);
            }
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
            if (!state.catalog || state.saving) return;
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
                    if (before.myself[action.key] !== Boolean(action.value)) rebuildSource = rebuildTarget = true;
                    break;
                case "relationship":
                    if (state.tab !== "another" || !before.another || !relationshipTypes.includes(action.value) ||
                        (action.value === "friend" && state.source.objectType !== "member")) return;
                    stagePair(pairKey(state.source, before.target), before.anotherBase, { ...before.another, type: action.value });
                    if (before.another.type !== action.value) rebuildSource = rebuildTarget = true;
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
        function updateTree(tree, side, rebuild, dirtyEndpoints, projection) {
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
                    relationshipRowKey: relationshipRowKey,
                    relationshipRows: row => showRelationships && readable(row)
                        ? projection.projected.get(objectKey(row)) || [] : []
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
                detail.classList.toggle("is-relationship-dirty", projection.dirtyRows.has(detail.dataset.relationshipPairKey));
            });
        }
        function render(rebuildSource, rebuildTarget) {
            const { source, target, myself, another, outgoing, error } = view;
            const hasUnsavedChanges = state.dirtyMyself.size > 0 || state.dirtyPairs.size > 0;
            saveButton.disabled = !hasUnsavedChanges || state.saving || state.saveUncertain;
            saveButton.textContent = state.saving ? "Saving..." : "Save";
            closeButton.disabled = cancelButton.disabled = state.saving;
            layout.inert = changes.inert = state.saving;
            form.setAttribute("aria-busy", String(state.saving));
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
            title.textContent = "Relationship Editor" + (source ? ": " + endpointContext(source) : "") +
                (myselfTab ? (checked.length ? " (" + checked.join(",") + ")" : "")
                    : another && target ? another.type === "none" ? " and " + endpointContext(target)
                        : " (" + another.type + "->" + endpointName(target) + ")" : "");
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
            const projection = projectRelationshipRows();
            updateTree(left.tree, "source", rebuildSource, dirtyEndpoints, projection);
            updateTree(right.tree, "target", rebuildTarget, dirtyEndpoints, projection);
            renderChanges();
            status.textContent = state.saving ? "Saving all changes..." : state.saveError || (myselfTab ? (myself ? "Myself choices loaded." : "Select an anchor or Member to load Myself choices.")
                : error ? "Could not load relationship. " + error
                : another ? "Relationship loaded."
                : !source ? "Select a source and target to load their relationship."
                : outgoing.length ? outgoing.map(item => item.type + " -> " + endpointContext(item.row)).join("; ") + ". Select a target."
                : "No outgoing relationship. Select a target to add one.");
        }

        function encodePolicy(draft) {
            const mode = value => value === "" ? "unset" : value === "inherit" ? "inherit" : "explicit";
            return {
                visibilityMode: mode(draft.visibility),
                visibilityTypeId: mode(draft.visibility) === "explicit" ? Number(draft.visibility) : null,
                permissionMode: mode(draft.permission),
                permissionCode: mode(draft.permission) === "explicit" ? draft.permission : null
            };
        }
        function encodeMyself(draft) {
            return { isEvolving: draft.evolving, isUnknown: draft.unknown, isArchived: draft.archived };
        }
        function buildSaveRequest() {
            const myself = [], other = [];
            for (const key of state.dirtyMyself) {
                const original = state.catalog.objectEntries.get(key).myself;
                const draft = state.myselfDrafts.get(key);
                myself.push({ source: state.myselfOccurrences.get(key), state: encodeMyself(draft),
                    expected: encodeMyself(original), policy: encodePolicy(draft), expectedPolicy: encodePolicy(original) });
            }
            for (const key of state.dirtyPairs) {
                const [sourceKey, targetKey] = key.split("\n");
                const original = state.catalog.objectEntries.get(sourceKey).outgoing.get(targetKey);
                const draft = state.pairDrafts.get(key);
                other.push({ ...state.pairOccurrences.get(key),
                    state: { relationshipTypeCode: draft.type, policy: draft.type === "none" ? null : encodePolicy(draft) },
                    expected: { anchorRelationshipId: original?.anchorRelationshipId ?? null,
                        relationshipTypeCode: original?.type ?? "none", policy: original?.policy ?? null } });
            }
            return { myself, other };
        }
        async function saveChanges() {
            if (!current() || !state.catalog || state.saving || state.saveUncertain ||
                (!state.dirtyMyself.size && !state.dirtyPairs.size)) return;
            const request = buildSaveRequest();
            state.saving = true;
            state.saveError = "";
            closeMenus();
            render(false, false);
            try {
                const payload = await window.PluralBridge.apiClient.saveRelationshipDialog(request);
                const receipt = payload?.selection;
                if (receipt?.myselfCount !== request.myself.length || receipt?.otherCount !== request.other.length)
                    throw new Error("The server did not confirm all changes.");
            } catch (error) {
                if (!current()) return;
                state.saving = false;
                const statusCode = error?.status;
                state.saveUncertain = statusCode === 409 || ![400, 401, 403, 404].includes(statusCode);
                state.saveError = statusCode === 409
                    ? "Save conflict. No changes from this request were committed. Close and reopen before saving."
                    : state.saveUncertain
                        ? "Save could not be confirmed. Close and reopen to verify the stored values before trying again."
                        : "Save failed. " + (error?.message || "Your changes are still in the dialog.");
                render(false, false);
                return;
            }
            if (!current()) return;
            host.closeDialog();
            try {
                await host.refreshAfterSave(snapshot.selectedPathKey);
            } catch {
                window.alert("Relationships were saved. Refresh the workspace to see the updated values.");
            }
        }
        const dismiss = () => { if (!state.saving) host.closeDialog(); };
        closeButton.addEventListener("click", dismiss, { signal });
        cancelButton.addEventListener("click", dismiss, { signal });
        dialog.addEventListener("cancel", event => { event.preventDefault(); dismiss(); }, { signal });
        form.addEventListener("submit", event => { event.preventDefault(); void saveChanges(); }, { signal });
        signal.addEventListener("abort", closeMenus, { once: true });
        void openWhenReady();

        async function openWhenReady() {
            try {
                const api = window.PluralBridge.apiClient;
                if (!api || typeof api.readRelationshipDialog !== "function" || typeof api.fetchJson !== "function")
                    throw new Error("The API client is unavailable.");
                const [payload, definitions] = await Promise.all([
                    api.readRelationshipDialog({ occurrences: dialogOccurrences() }, signal),
                    loadRelationshipDefinitions(api, signal)
                ]);
                if (!current()) { if (!signal.aborted) host.closeDialog(); return; }
                populateRelationshipChoices(definitions);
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
                if (report) window.alert("Could not open Relationship Editor. " + (error && error.message ? error.message : "The relationship could not be loaded."));
            }
        }
    }
    return { present: present };
})();
