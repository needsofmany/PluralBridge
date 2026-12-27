// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.addMemberDialog = (function () {
    "use strict";

    /** Connects the new Member view to the existing members-owned services. */
    async function present(host, opener) {
        const snapshot = host.readMapSnapshot();
        const openedAccountId = snapshot.accountId || host.currentAccountId();
        const rows = snapshot.rows || [];
        const byPath = new Map(rows.map(row => [row.pathKey, row]));
        const selected = host.containingAnchor(snapshot);
        const controller = new AbortController();
        host.setOpener(opener);
        host.setController(controller);

        const destinations = rows.filter(row => row.pathKey).map(row => ({
            id: row.pathKey,
            parentId: row.parentPathKey || null,
            type: row.objectType,
            name: host.destinationDisplayName(row),
            label: row.nodeLabel || host.destinationDisplayName(row),
            header: row.header === true,
            selectable: host.isModeDestination(row, "member")
        }));
        const expansion = host.createTreeExpansion(rows);
        const expandedIds = Object.keys(expansion.structureOpen)
            .filter(key => expansion.structureOpen[key] === true);
        const choices = {};
        for (const kind of ["visibility", "permission"]) {
            choices[kind] = host.policyChoices(kind, false).map(choice => ({
                value: choice.id,
                label: choice.label,
                disabled: choice.disabled === true
            }));
        }

        function isCurrent() {
            return !controller.signal.aborted &&
                (!openedAccountId || host.currentAccountId() === openedAccountId);
        }

        try {
            return await window.PluralBridge.addMemberView.open({
                signal: controller.signal,
                theme: document.documentElement.dataset.theme,
                followTheme: true,
                destinations,
                choices,
                async loadVisibilityChoices(destinationId) {
                    const items = await window.PluralBridge.policyDropdown.loadVisibilityChoices(byPath.get(destinationId), false, null, controller.signal);
                    return items.map(choice => ({ value: choice.id, label: choice.label, disabled: choice.disabled === true }));
                },
                async loadPermissionChoices(destinationId) {
                    const items = await window.PluralBridge.policyDropdown.loadPermissionChoices(byPath.get(destinationId), false, controller.signal);
                    return items.map(choice => ({ value: choice.id, label: choice.label, disabled: choice.disabled === true }));
                },
                expandedIds,
                value: {
                    destinationId: host.isModeDestination(selected, "member") ? selected.pathKey : null,
                    color: "#3aa655",
                    visibility: "inherit",
                    permission: "inherit"
                },
                isCurrent,
                onCreated: dialog => host.setDialog(dialog),
                onClose: () => host.closeDialog(),
                onAvatarCreated: url => host.trackAvatarUrl(url),
                isAvatarCommitted: url => host.avatarUrlIsCommitted(url),
                async onSubmit(draft) {
                    if (!isCurrent()) {
                        host.closeDialog();
                        return null;
                    }
                    if (!host.currentAccountId()) {
                        return { status: "The signed-in account is not available, so this member was not created." };
                    }
                    const destination = byPath.get(draft.destinationId);
                    if (!host.isModeDestination(destination, "member")) {
                        return { status: "Select a system, group, or place before saving this member." };
                    }
                    const outcome = await host.createMember({
                        displayName: draft.name,
                        pronouns: draft.pronouns,
                        description: draft.description,
                        color: draft.color,
                        visibility: draft.visibility,
                        permission: draft.permission,
                        avatarObjectUrl: draft.avatarUrl,
                        destination: destination,
                        rows: rows
                    });
                    if (!isCurrent()) {
                        host.closeDialog();
                        return null;
                    }
                    if (outcome && outcome.error) {
                        throw new Error(outcome.status || "The member could not be created.");
                    }
                    if (outcome && outcome.created) {
                        host.closeDialog();
                    }
                    return outcome;
                }
            });
        } catch (error) {
            if (controller.signal.aborted) return null;
            host.closeDialog();
            console.error("Add Member could not open.", error);
            window.alert("Add Member could not open. " + error.message);
            return null;
        }
    }

    return Object.freeze({ present });
})();
