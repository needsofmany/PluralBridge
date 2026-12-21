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
        let source = isEndpoint(selected) ? selected : host.containingAnchor(snapshot);
        let target = null;
        let activeTab = "myself";
        let otherType = "none";
        let myselfReadVersion = 0;
        let myselfReadPath = "";
        let myselfReadState = "idle";
        let myselfReadError = "";
        let anotherReadVersion = 0;
        let anotherReadPair = "";
        let anotherReadState = "idle";
        let anotherReadError = "";
        let outgoingReadVersion = 0;
        let outgoingReadPath = "";
        let outgoingReadState = "idle";
        let outgoingMessage = "";
        let dialogReadVersion = 0;
        let dialogReadController = null;
        let dialogReadPromise = null;
        let dialogReadState = "idle";
        let dialogReadError = "";
        let dialogPayload = null;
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
        const policyState = {
            myself: { visibility: "", permission: "" },
            another: { visibility: "", permission: "" }
        };
        const myselfSnapshots = {};
        const myselfDrafts = {};
        const anotherSnapshots = {};
        const anotherDrafts = {};
        const targetSnapshots = {};
        const targetDrafts = {};
        const modifiedClass = (window.PluralBridge.memberChanges && window.PluralBridge.memberChanges.modifiedClass) || "pb-control-modified";

        const dialog = element("dialog", "member-add-dialog member-relationship-dialog");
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
            input.addEventListener("change", function () {
                rememberMyselfDraft();
                paintTitle();
                paintDirty();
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
                if (input.checked) {
                    otherType = input.value;
                    rememberAnotherDraft();
                    paintTitle();
                    paintPreview();
                    paintPolicyState();
                    paintDirty();
                }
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
                    getValue: function () { return policyState[tab][kind]; },
                    setValue: function (value) {
                        if (!policyReady(tab)) return;
                        policyState[tab][kind] = value;
                        if (tab === "myself") rememberMyselfDraft();
                        else rememberAnotherDraft();
                        paintDirty();
                    }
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
        function startDialogRead() {
            if (dialogReadPromise && ["loading", "loaded"].includes(dialogReadState)) return dialogReadPromise;
            dialogReadVersion += 1;
            if (dialogReadController) dialogReadController.abort();
            const version = dialogReadVersion;
            const request = new AbortController();
            dialogReadController = request;
            dialogReadState = "loading";
            dialogReadError = "";
            dialogPayload = null;
            dialogReadPromise = (async function () {
                const api = window.PluralBridge.apiClient;
                if (!api || typeof api.readRelationshipDialog !== "function") throw new Error("The API client is unavailable.");
                const payload = await api.readRelationshipDialog({ occurrences: dialogOccurrences() }, request.signal);
                if (!current() || version !== dialogReadVersion || request.signal.aborted) return null;
                const selection = payload && payload.selection;
                if (!selection || !Array.isArray(selection.sources) || !selection.newRelationshipPolicy) {
                    throw new Error("The API returned an invalid relationship dialog selection.");
                }
                dialogPayload = selection;
                dialogReadState = "loaded";
                return selection;
            })().catch(function (error) {
                if (!current() || version !== dialogReadVersion || request.signal.aborted) throw error;
                dialogReadState = "error";
                dialogReadError = error && error.message ? error.message : "The relationship could not be loaded.";
                throw error;
            }).finally(function () {
                if (current() && version === dialogReadVersion) dialogReadController = null;
            });
            return dialogReadPromise;
        }
        function sourceEntry(row) {
            if (!dialogPayload || !row) return null;
            const key = occurrenceKey(relationshipEndpoint(row));
            return dialogPayload.sources.find(item => item && item.source && occurrenceKey(item.source) === key) || null;
        }
        function copyMyself(view) {
            return {
                evolving: view.evolving === true,
                unknown: view.unknown === true,
                archived: view.archived === true,
                visibility: view.visibility || "",
                permission: view.permission || ""
            };
        }
        function currentMyself() {
            return copyMyself({
                evolving: flags.evolving.checked,
                unknown: flags.unknown.checked,
                archived: flags.archived.checked,
                visibility: policyState.myself.visibility,
                permission: policyState.myself.permission
            });
        }
        function applyMyself(view) {
            flags.evolving.checked = view.evolving === true;
            flags.unknown.checked = view.unknown === true;
            flags.archived.checked = view.archived === true;
            policyState.myself.visibility = view.visibility || "";
            policyState.myself.permission = view.permission || "";
        }
        function rememberMyselfDraft() {
            if (!source || myselfReadState !== "loaded" || !myselfSnapshots[source.pathKey]) return;
            myselfDrafts[source.pathKey] = currentMyself();
        }
        function pairKey(sourceRow, targetRow) {
            return sourceRow && targetRow ? sourceRow.pathKey + "\n" + targetRow.pathKey : "";
        }
        function copyAnother(view) {
            return {
                type: view.type || "none",
                visibility: view.visibility || "",
                permission: view.permission || ""
            };
        }
        function currentAnother() {
            return copyAnother({
                type: otherType,
                visibility: policyState.another.visibility,
                permission: policyState.another.permission
            });
        }
        function applyAnother(view) {
            otherType = view.type || "none";
            policyState.another.visibility = view.visibility || "";
            policyState.another.permission = view.permission || "";
        }
        function rememberAnotherDraft() {
            const key = pairKey(source, target);
            if (!key || anotherReadState !== "loaded" || !anotherSnapshots[key]) return;
            anotherDrafts[key] = currentAnother();
        }
        function rememberTargetDraft() {
            if (!source || targetSnapshots[source.pathKey] === undefined) return;
            targetDrafts[source.pathKey] = target ? target.pathKey : "";
        }
        function markModified(node, dirty) {
            if (node) node.classList.toggle(modifiedClass, dirty === true);
        }
        function paintDirty() {
            const myselfSnap = source ? myselfSnapshots[source.pathKey] : null;
            const myselfView = currentMyself();
            markModified(flags.evolving, Boolean(myselfSnap) && myselfView.evolving !== myselfSnap.evolving);
            markModified(flags.unknown, Boolean(myselfSnap) && myselfView.unknown !== myselfSnap.unknown);
            markModified(flags.archived, Boolean(myselfSnap) && myselfView.archived !== myselfSnap.archived);
            const myselfVisibility = policyRoots.myself[0];
            const myselfPermission = policyRoots.myself[1];
            markModified(myselfVisibility, Boolean(myselfSnap) && myselfView.visibility !== myselfSnap.visibility);
            markModified(myselfPermission, Boolean(myselfSnap) && myselfView.permission !== myselfSnap.permission);
            const anotherSnap = anotherSnapshots[pairKey(source, target)];
            const anotherView = currentAnother();
            Object.keys(radios).forEach(type => {
                markModified(radios[type], Boolean(anotherSnap) && anotherView.type !== anotherSnap.type && type === otherType);
            });
            markModified(anotherChoices, Boolean(anotherSnap) && anotherView.type !== anotherSnap.type);
            markModified(policyRoots.another[0], Boolean(anotherSnap) && anotherView.visibility !== anotherSnap.visibility);
            markModified(policyRoots.another[1], Boolean(anotherSnap) && anotherView.permission !== anotherSnap.permission);
            const targetSnap = source ? targetSnapshots[source.pathKey] : undefined;
            markModified(right.column, targetSnap !== undefined && (target ? target.pathKey : "") !== targetSnap);
            saveButton.disabled = true;
        }
        function nodeTitle(row, selectable) {
            const label = row && row.nodeLabel ? String(row.nodeLabel) : "";
            if (selectable) return label;
            const explanation = row && row.objectType === "member"
                ? "Select a Member to describe a Member relationship."
                : "This heading cannot be selected.";
            return label ? label + ". " + explanation : explanation;
        }
        function invalidateMyself() {
            rememberMyselfDraft();
            myselfReadVersion += 1;
            myselfReadPath = "";
            myselfReadState = "idle";
            myselfReadError = "";
            policyState.myself.visibility = "";
            policyState.myself.permission = "";
            Object.values(flags).forEach(input => { input.checked = false; });
        }
        function paintMyselfReadState() {
            Object.values(flags).forEach(input => { input.disabled = myselfReadState !== "loaded"; });
            panels.myself.setAttribute("aria-busy", myselfReadState === "loading" ? "true" : "false");
            status.textContent = activeTab !== "myself" ?
                (anotherReadState === "loading" ? "Loading relationship..."
                : anotherReadState === "error" ? "Could not load relationship. " + anotherReadError
                : anotherReadState === "loaded" ? "Relationship loaded. Saving is not available yet."
                : outgoingReadState === "loading" ? "Loading source relationships..."
                : outgoingMessage || "Select a source and target to load their relationship.")
                : myselfReadState === "loading" ? "Loading Myself choices..."
                : myselfReadState === "error" ? "Could not load Myself choices. " + myselfReadError
                : myselfReadState === "loaded" ? "Myself choices loaded. Saving is not available yet."
                : "Select an anchor or Member to load Myself choices.";
            paintPolicyState();
            paintDirty();
        }
        async function loadMyself() {
            if (!current() || activeTab !== "myself" || !isEndpoint(source)) return;
            if (myselfReadPath === source.pathKey && ["loading", "loaded"].includes(myselfReadState)) return;
            invalidateMyself();
            const version = myselfReadVersion;
            const selectedSource = source;
            myselfReadPath = selectedSource.pathKey;
            myselfReadState = "loading";
            paintMyselfReadState();
            paintTitle();
            try {
                await startDialogRead();
                if (!current() || version !== myselfReadVersion) return;
                const entry = sourceEntry(selectedSource);
                const state = entry && entry.myself;
                if (!state || state.objectType !== selectedSource.objectType ||
                    String(state.objectId).toLowerCase() !== String(selectedSource.objectId).toLowerCase() ||
                    [state.isEvolving, state.isUnknown, state.isArchived].some(value => typeof value !== "boolean")) {
                    throw new Error(dialogReadError || "The API returned an invalid Myself selection.");
                }
                applyPolicy("myself", state.policy);
                const loadedMyself = copyMyself({
                    evolving: state.isEvolving,
                    unknown: state.isUnknown,
                    archived: state.isArchived,
                    visibility: policyState.myself.visibility,
                    permission: policyState.myself.permission
                });
                myselfSnapshots[selectedSource.pathKey] = loadedMyself;
                applyMyself(myselfDrafts[selectedSource.pathKey] || loadedMyself);
                myselfReadState = "loaded";
            } catch (error) {
                if (!current() || version !== myselfReadVersion) return;
                myselfReadState = "error";
                myselfReadError = error && error.message ? error.message : "Please select the row again to retry.";
            } finally {
                if (current() && version === myselfReadVersion) {
                    paintMyselfReadState();
                    paintTitle();
                }
            }
        }
        function closeMenus() { policyMenus.forEach(menu => menu.close()); }
        function applyPolicy(tab, policy) {
            if (!policy || !["inherit", "unset", "explicit"].includes(policy.visibilityMode) ||
                !["inherit", "unset", "explicit"].includes(policy.permissionMode) ||
                (policy.visibilityMode === "explicit" ? ![1, 2, 3].includes(policy.visibilityTypeId) : policy.visibilityTypeId != null) ||
                (policy.permissionMode === "explicit" ? !["viewer", "editor", "manager", "owner"].includes(policy.permissionCode) : policy.permissionCode != null)) {
                throw new Error("The API returned invalid relationship policies.");
            }
            if (tab === "another" && (policy.visibilityMode === "unset" || policy.permissionMode === "unset")) {
                throw new Error("This relationship has an unset policy in the database. No replacement value was selected.");
            }
            policyState[tab].visibility = policy.visibilityMode === "explicit" ? String(policy.visibilityTypeId)
                : policy.visibilityMode === "unset" ? "" : "inherit";
            policyState[tab].permission = policy.permissionMode === "explicit" ? policy.permissionCode
                : policy.permissionMode === "unset" ? "" : "inherit";
        }
        function policyReady(tab) {
            return tab === "myself" ? myselfReadState === "loaded"
                : anotherReadState === "loaded" && otherType !== "none";
        }
        function paintPolicyState() {
            policyMenus.forEach(menu => menu.refresh());
            for (const tab of ["myself", "another"]) {
                const disabled = !policyReady(tab);
                policyRoots[tab].forEach(root => {
                    root.inert = disabled;
                    root.setAttribute("aria-disabled", disabled ? "true" : "false");
                    root.querySelectorAll("button").forEach(button => { button.disabled = disabled; });
                    if (tab === "another" && anotherReadState !== "loaded") {
                        const message = anotherReadState === "loading" ? "Loading..."
                            : anotherReadState === "error" ? "Unavailable" : "Select a target";
                        root.querySelectorAll(".member-policy-value").forEach(value => { value.textContent = message; });
                        root.querySelectorAll("button").forEach(button => { button.setAttribute("aria-label", message); });
                    }
                });
            }
            Object.values(radios).forEach(input => { input.disabled = anotherReadState !== "loaded"; });
        }
        function invalidateAnother() {
            rememberAnotherDraft();
            anotherReadVersion += 1;
            anotherReadPair = "";
            anotherReadState = "idle";
            anotherReadError = "";
            otherType = "none";
            policyState.another.visibility = "";
            policyState.another.permission = "";
        }
        function invalidateOutgoing() {
            outgoingReadVersion += 1;
            outgoingReadPath = "";
            outgoingReadState = "idle";
            outgoingMessage = "";
        }
        function outgoingRows(entry, selectedSource) {
            const byOccurrence = new Map();
            for (const row of rows) {
                if (!isEndpoint(row) || objectKey(source) === objectKey(row)) continue;
                if ((selectedSource.objectType === "member") !== (row.objectType === "member")) continue;
                const key = occurrenceKey(relationshipEndpoint(row));
                if (!byOccurrence.has(key)) byOccurrence.set(key, row);
            }
            return (entry.outgoing || []).map(item => {
                const row = item && item.target ? byOccurrence.get(occurrenceKey(item.target)) : null;
                if (!row || !["friend", "sibling", "associated", "related"].includes(item.relationshipTypeCode) ||
                    (item.relationshipTypeCode === "friend" && selectedSource.objectType !== "member")) {
                    throw new Error("The API returned an invalid outgoing target.");
                }
                return { row: row, type: item.relationshipTypeCode, item: item };
            });
        }
        async function loadOutgoing() {
            if (!current() || activeTab !== "another" || !isEndpoint(source) || target) return;
            if (outgoingReadPath === source.pathKey && ["loading", "loaded"].includes(outgoingReadState)) return;
            invalidateOutgoing();
            const version = outgoingReadVersion;
            const selectedSource = source;
            outgoingReadPath = selectedSource.pathKey;
            outgoingReadState = "loading";
            paintMyselfReadState();
            try {
                await startDialogRead();
                if (!current() || version !== outgoingReadVersion) return;
                const entry = sourceEntry(selectedSource);
                if (!entry || !Array.isArray(entry.outgoing)) throw new Error(dialogReadError || "The API returned invalid outgoing relationships.");
                const outgoing = outgoingRows(entry, selectedSource);
                outgoingReadState = "loaded";
                if (targetDrafts[selectedSource.pathKey] !== undefined) {
                    const draftPath = targetDrafts[selectedSource.pathKey];
                    target = draftPath ? rows.find(row => row.pathKey === draftPath) || null : null;
                    if (targetSnapshots[selectedSource.pathKey] === undefined) {
                        targetSnapshots[selectedSource.pathKey] = outgoing.length === 1 ? outgoing[0].row.pathKey : "";
                    }
                    if (target) {
                        paint(false);
                        void loadAnother();
                    }
                    return;
                }
                if (target) return;
                if (outgoing.length === 1) {
                    target = outgoing[0].row;
                    let row = target;
                    const seen = new Set();
                    let expanded = false;
                    while (row && row.parentPathKey && !seen.has(row.parentPathKey)) {
                        seen.add(row.parentPathKey);
                        if (targetExpansion.structureOpen[row.parentPathKey] !== true) {
                            targetExpansion.structureOpen[row.parentPathKey] = true;
                            expanded = true;
                        }
                        row = rows.find(parent => parent.pathKey === row.parentPathKey);
                    }
                    if (expanded) paintTree(right.tree, "target");
                    targetSnapshots[selectedSource.pathKey] = target.pathKey;
                    targetDrafts[selectedSource.pathKey] = target.pathKey;
                    paint(false);
                    void loadAnother();
                } else {
                    targetSnapshots[selectedSource.pathKey] = "";
                    if (targetDrafts[selectedSource.pathKey] === undefined) targetDrafts[selectedSource.pathKey] = "";
                    outgoingMessage = outgoing.length
                        ? outgoing.map(item => item.type + " -> " + endpointContext(item.row)).join("; ") + ". Select a target."
                        : "No outgoing relationship. Select a target to add one.";
                }
            } catch (error) {
                if (!current() || version !== outgoingReadVersion) return;
                outgoingReadState = "error";
                outgoingMessage = "Could not load source relationships. " +
                    (error && error.message ? error.message : "Select the source again to retry.");
            } finally {
                if (current() && version === outgoingReadVersion) paintMyselfReadState();
            }
        }
        async function loadAnother() {
            if (!current() || activeTab !== "another" || !source || !canSelectTarget(target)) return;
            const pair = source.pathKey + "\n" + target.pathKey;
            if (anotherReadPair === pair && ["loading", "loaded"].includes(anotherReadState)) return;
            invalidateAnother();
            const version = anotherReadVersion;
            const selectedSource = source;
            const selectedTarget = target;
            anotherReadPair = pair;
            anotherReadState = "loading";
            paint(false);
            try {
                await startDialogRead();
                if (!current() || version !== anotherReadVersion) return;
                const entry = sourceEntry(selectedSource);
                if (!entry || !Array.isArray(entry.outgoing)) throw new Error(dialogReadError || "The API returned an invalid relationship selection.");
                const targetKey = occurrenceKey(relationshipEndpoint(selectedTarget));
                const match = entry.outgoing.find(item => item && item.target && occurrenceKey(item.target) === targetKey);
                if (match) {
                    if (!["friend", "sibling", "associated", "related"].includes(match.relationshipTypeCode) ||
                        (match.relationshipTypeCode === "friend" && selectedSource.objectType !== "member") ||
                        !match.anchorRelationshipId) {
                        throw new Error("The API returned an invalid relationship selection.");
                    }
                    applyPolicy("another", match.policy);
                    otherType = match.relationshipTypeCode;
                } else {
                    applyPolicy("another", dialogPayload.newRelationshipPolicy);
                    otherType = "none";
                }
                const loadedAnother = currentAnother();
                const loadedPair = pairKey(selectedSource, selectedTarget);
                anotherSnapshots[loadedPair] = loadedAnother;
                applyAnother(anotherDrafts[loadedPair] || loadedAnother);
                anotherReadState = "loaded";
            } catch (error) {
                if (!current() || version !== anotherReadVersion) return;
                anotherReadState = "error";
                anotherReadError = error && error.message ? error.message : "Please select the target again to retry.";
            } finally {
                if (current() && version === anotherReadVersion) paint(false);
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
                const selectable = side === "source" ? isEndpoint(row) : canSelectTarget(row);
                button.disabled = !selectable;
                button.setAttribute("aria-disabled", selectable ? "false" : "true");
                button.classList.toggle("is-not-destination", !selectable);
                button.classList.toggle("is-relationship-unavailable", !selectable);
                const title = nodeTitle(row, selectable);
                button.title = title;
                if (button.parentElement) button.parentElement.title = title;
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
                nodeTitle: nodeTitle,
                canSelect: function (row) {
                    if (!isEndpoint(row)) return false;
                    if (side === "source") return true;
                    return canSelectTarget(row);
                },
                onSelect: function (row) {
                    if (side === "target" && !canSelectTarget(row)) return;
                    if (side === "source" && !isEndpoint(row)) return;
                    if (!current()) { host.closeDialog(); return; }
                    closeMenus();
                    if (side === "source") {
                        rememberMyselfDraft();
                        rememberAnotherDraft();
                        rememberTargetDraft();
                        invalidateOutgoing();
                        source = row;
                        target = null;
                        invalidateAnother();
                        invalidateMyself();
                    } else {
                        if (!target || target.pathKey !== row.pathKey) invalidateAnother();
                        target = row;
                        rememberTargetDraft();
                    }
                    paint(false);
                    if (side === "source" && activeTab === "myself") void loadMyself();
                    if (side === "source" && activeTab === "another") void loadOutgoing();
                    if (activeTab === "another") void loadAnother();
                },
                onChange: function () {
                    if (side === "source" || activeTab === "another") paintTree(tree, side);
                }
            });
            paintTreeState(tree, side);
        }
        function paintTitle() {
            const myselfTypes = Object.keys(flags).filter(type => flags[type].checked);
            const myselfSuffix = source && myselfTypes.length ? " (" + myselfTypes.join(",") + ")" : "";
            title.textContent = activeTab === "myself"
                ? "Add Relationship to:" + (source ? " " + endpointContext(source) : "") + myselfSuffix
                : "Add Relationship between" + (source ? " " + endpointContext(source) : "") +
                    (source && target && anotherReadState === "loaded"
                        ? " (" + otherType + "->" + endpointName(target) + ")" : "");
        }
        function paint(rebuildTrees = true) {
            paintTitle();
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
            Object.keys(radios).forEach(type => { radios[type].checked = anotherReadState === "loaded" && type === otherType; });
            if (rebuildTrees) {
                paintTree(left.tree, "source");
                paintTree(right.tree, "target");
            } else {
                paintTreeState(left.tree, "source");
                paintTreeState(right.tree, "target");
            }
            paintPreview();
            paintMyselfReadState();
            paintDirty();
        }
        function selectTab(tab) {
            if (!current()) { host.closeDialog(); return; }
            closeMenus();
            activeTab = tab;
            dialog.dataset.relationshipTab = tab;
            paint(false);
            if (activeTab === "myself") void loadMyself();
            if (activeTab === "another") {
                void loadOutgoing();
                void loadAnother();
            }
        }
        closeButton.addEventListener("click", function () { host.closeDialog(); }, { signal });
        cancelButton.addEventListener("click", function () { host.closeDialog(); }, { signal });
        dialog.addEventListener("cancel", function (event) { event.preventDefault(); host.closeDialog(); }, { signal });
        form.addEventListener("submit", function (event) { event.preventDefault(); }, { signal });
        signal.addEventListener("abort", closeMenus, { once: true });
        signal.addEventListener("abort", function () {
            dialogReadVersion += 1;
            if (dialogReadController) dialogReadController.abort();
            myselfReadVersion += 1;
            anotherReadVersion += 1;
            outgoingReadVersion += 1;
        }, { once: true });
        document.body.appendChild(dialog);
        paint();
        dialog.showModal();
        tabButtons.myself.focus();
        void startDialogRead().catch(function () {});
        void loadMyself();
    }
    return { present: present };
})();
