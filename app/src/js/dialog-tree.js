/**
 * Dialog destination tree. It draws the creation and relationship trees and their expansion.
 * Callers own each expansion object returned by createTreeExpansion. This file does not keep one.
 * leadingRows, selectedPathKey, canSelect, onSelect, onChange, titles, emptyText, and inlineMembers come from the caller.
 * Creation and Relationship pass inlineMembers. Relationship also supplies optional nodeText and relationshipRows callbacks.
 * dialogOutlineIcon and dialogChevron are shared with the Add menu and the creation dialog. members.js forwards them.
 * This file does not own destination rules, account rows, preview maps, custom relationship types, the dialog slot, or Save paths.
 */

window.PluralBridge = window.PluralBridge || {};

/**
 * Builds the destination tree.
 * Expansion state stays with the caller. Two calls return independent objects.
 * @returns {object} The dialog tree API.
 */
window.PluralBridge.dialogTree = (function () {
    /**
     * Draws the outline icon for a dialog object type.
     *
     * @param {string} objectType account, system, group, place, member, relationship, or another type, which draws the unset mark.
     * @returns {SVGElement} The icon.
     */
    function dialogOutlineIcon(objectType) {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-tree-node-icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "20");
        svg.setAttribute("height", "20");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "2.5");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");

        /**
         * Appends one SVG shape to the dialog icon being drawn.
         *
         * @param {string} tagName SVG element name.
         * @param {object} attributes Attribute names and values.
         * @returns {void} Nothing is returned.
         */
        function shape(tagName, attributes) {
            const node = document.createElementNS(svgNamespace, tagName);
            /**
             * Copies one attribute onto that shape.
             *
             * @param {string} name Attribute name.
             * @returns {void} Nothing is returned.
             */
            Object.keys(attributes).forEach(function (name) {
                node.setAttribute(name, attributes[name]);
            });
            svg.appendChild(node);
        }

        if (objectType === "system") {
            shape("rect", { x: "16", y: "16", width: "6", height: "6", rx: "1" });
            shape("rect", { x: "2", y: "16", width: "6", height: "6", rx: "1" });
            shape("rect", { x: "9", y: "2", width: "6", height: "6", rx: "1" });
            shape("path", { d: "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3" });
            shape("path", { d: "M12 12V8" });
        } else if (objectType === "group") {
            shape("path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" });
            shape("circle", { cx: "9", cy: "7", r: "4" });
            shape("path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" });
            shape("path", { d: "M16 3.13a4 4 0 0 1 0 7.75" });
        } else if (objectType === "place") {
            shape("path", { d: "M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8" });
            shape("path", { d: "M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" });
        } else if (objectType === "member") {
            shape("path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" });
            shape("circle", { cx: "12", cy: "7", r: "4" });
        } else if (objectType === "account") {
            shape("circle", { cx: "12", cy: "8", r: "3" });
            shape("path", { d: "M5 19a7 7 0 0 1 14 0" });
        } else if (objectType === "delete") {
            shape("path", { d: "M3 6h18M8 6V4h8v2M5 6l1 14h12l1-14M10 10v6M14 10v6" });
        } else if (objectType === "relationship") {
            shape("path", { d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" });
            shape("path", { d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" });
        } else {
            return null;
        }

        return svg;
    }

    /**
     * Draws an expanded or collapsed tree chevron.
     *
     * @param {boolean} expanded True adds the expanded class.
     * @returns {SVGElement} The chevron.
     */
    function dialogChevron(expanded) {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-tree-chevron" + (expanded ? " is-expanded" : ""));
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("d", "M9 5.5 16.5 12 9 18.5");
        path.setAttribute("fill", "none");
        path.setAttribute("stroke", "currentColor");
        path.setAttribute("stroke-width", "1.75");
        path.setAttribute("stroke-linecap", "round");
        path.setAttribute("stroke-linejoin", "round");
        svg.appendChild(path);
        return svg;
    }

    /**
     * Groups map rows under their parent path and opens structural branches.
     *
     * @param {Array<object>} rows Map rows. Rows without a parent path are roots.
     * @returns {object} children, structureOpen, and membersOpen. Member lists start closed.
     */
    function createTreeExpansion(rows) {
        const children = {};
        /**
         * Adds one child row to its parent list.
         *
         * @param {object} row Map row. A row without parentPathKey is skipped.
         * @returns {void} Nothing is returned.
         */
        rows.forEach(function (row) {
            if (!row.parentPathKey) {
                return;
            }
            if (!children[row.parentPathKey]) {
                children[row.parentPathKey] = [];
            }
            children[row.parentPathKey].push(row);
        });
        const structureOpen = {};
        const membersOpen = {};
        /**
         * Opens a parent that has a non-member child and leaves its member list closed.
         *
         * @param {string} key Parent path key.
         * @returns {void} Nothing is returned.
         */
        Object.keys(children).forEach(function (key) {
            const list = children[key];
            /**
             * Reports whether a child list contains a structural row.
             *
             * @param {object} row Child row.
             * @returns {boolean} True when the row is not a member.
             */
            const hasStructure = list.some(function (row) {
                return row.objectType !== "member";
            });
            if (hasStructure) {
                structureOpen[key] = true;
            }
            membersOpen[key] = false;
        });
        return {
            children: children,
            structureOpen: structureOpen,
            membersOpen: membersOpen
        };
    }

    /**
     * Reads the children stored for one path.
     *
     * @param {object} expansion Expansion from createTreeExpansion.
     * @param {string} pathKey Parent path. A missing key returns an empty list.
     * @returns {Array<object>} The child rows.
     */
    function treeChildren(expansion, pathKey) {
        return pathKey && expansion.children[pathKey] ? expansion.children[pathKey] : [];
    }

    /**
     * Reports whether every structural branch and member list is open.
     *
     * @param {object} expansion Tree expansion state.
     * @returns {boolean} True when nothing that can open is still closed.
     */
    function treeFullyOpen(expansion) {
        const keys = Object.keys(expansion.children);
        for (let index = 0; index < keys.length; index += 1) {
            const key = keys[index];
            const list = expansion.children[key];
            /**
             * Reports whether a child list contains a structural row.
             *
             * @param {object} row Child row.
             * @returns {boolean} True when the row is not a member.
             */
            const hasStructure = list.some(function (row) {
                return row.objectType !== "member";
            });
            /**
             * Reports whether a child list contains a member.
             *
             * @param {object} row Child row.
             * @returns {boolean} True when the row is a member.
             */
            const hasMembers = list.some(function (row) {
                return row.objectType === "member";
            });
            if ((hasStructure || hasMembers) && expansion.structureOpen[key] !== true) {
                return false;
            }
            if (hasStructure && hasMembers && expansion.membersOpen[key] !== true) {
                return false;
            }
        }
        return true;
    }

    /**
     * Opens or closes every structural branch and member list.
     *
     * @param {object} expansion Tree expansion state.
     * @param {boolean} open True opens both kinds of list.
     * @returns {void} Nothing is returned.
     */
    function setTreeFullyOpen(expansion, open) {
        /**
         * Sets one parent branch and its member list.
         *
         * @param {string} key Parent path key.
         * @returns {void} Nothing is returned.
         */
        Object.keys(expansion.children).forEach(function (key) {
            expansion.structureOpen[key] = open;
            expansion.membersOpen[key] = open;
        });
    }

    /**
     * Redraws a dialog tree and restores its scroll and focused row.
     *
     * @param {HTMLElement} host Tree container.
     * @param {Array<object>} rows Map rows.
     * @param {object} expansion Open and closed state.
     * @param {object} options leadingRows, selectedPathKey, canSelect, disableUnselectable, onSelect, onChange, memberTitle, emptyText, and inlineMembers. inlineMembers draws member rows in map order. disableUnselectable uses native disabled buttons for unavailable nodes.
     * @returns {void} Nothing is returned.
     */
    function renderDialogTree(host, rows, expansion, options) {
        const scrollTop = host.scrollTop;
        const active = document.activeElement;
        const restorePath = active && host.contains(active) ? active.getAttribute("data-path-key") : "";
        const restoreToggle = Boolean(active && active.classList.contains("member-system-tree-toggle"));
        host.replaceChildren();
        const canSelect = options && typeof options.canSelect === "function"
            ? options.canSelect
            /**
             * Default selection rule used when the tree options do not supply canSelect.
             *
             * @returns {boolean} Always true.
             */
            : function () { return true; };
        const selectedPathKey = options && options.selectedPathKey ? options.selectedPathKey : "";

        /**
         * Tells the dialog that the tree changed.
         *
         * @returns {void} A missing onChange does nothing.
         */
        function notify() {
            if (options && typeof options.onChange === "function") {
                options.onChange();
            }
        }

        /**
         * Draws the member-list toggle under a structural row.
         *
         * @param {object} parent Row that owns the members.
         * @param {Array<object>} members Member rows shown when the list is open.
         * @param {number} level Indent level.
         * @returns {void} Nothing is returned.
         */
        function appendMembersToggle(parent, members, level) {
            const open = expansion.membersOpen[parent.pathKey] === true;
            const nodeRow = document.createElement("div");
            nodeRow.className = "member-system-node-row";
            nodeRow.style.setProperty("--system-node-level", String(level));
            const toggle = document.createElement("button");
            toggle.type = "button";
            toggle.className = "member-system-tree-toggle member-member-list-toggle";
            toggle.setAttribute("data-path-key", "members:" + parent.pathKey);
            toggle.setAttribute("aria-expanded", String(open));
            toggle.setAttribute("aria-label", open ? "Collapse members" : "Expand members");
            toggle.appendChild(dialogChevron(open));
            const text = document.createElement("span");
            text.textContent = "Members";
            toggle.appendChild(text);
            /**
             * Toggles this member list and notifies the dialog.
             *
             * @returns {void} Nothing is returned.
             */
            toggle.addEventListener("click", function () {
                expansion.membersOpen[parent.pathKey] = !open;
                notify();
            });
            nodeRow.appendChild(toggle);
            host.appendChild(nodeRow);
            if (open) {
                /**
                 * Draws one member under the open member list.
                 *
                 * @param {object} child Member row.
                 * @returns {void} Nothing is returned.
                 */
                members.forEach(function (child) {
                    appendRow(child, level + 1);
                });
            }
        }

        /**
         * Draws one tree row, its children, and its selection button.
         *
         * @param {object} row Map row.
         * @param {number} level Indent level.
         * @returns {void} Nothing is returned.
         */
        function appendRow(row, level) {
            const list = treeChildren(expansion, row.pathKey);
            /**
             * Keeps the structural children of a row.
             *
             * @param {object} child Child row.
             * @returns {boolean} True when the child is not a member.
             */
            const structural = list.filter(function (child) {
                return child.objectType !== "member";
            });
            /**
             * Keeps the member children of a row.
             *
             * @param {object} child Child row.
             * @returns {boolean} True when the child is a member.
             */
            const members = list.filter(function (child) {
                return child.objectType === "member";
            });
            const structureShown = expansion.structureOpen[row.pathKey] === true;
            const nodeRow = document.createElement("div");
            nodeRow.className = "member-system-node-row";
            nodeRow.style.setProperty("--system-node-level", String(level));
            if (structural.length || members.length) {
                const toggle = document.createElement("button");
                toggle.type = "button";
                toggle.className = "member-system-tree-toggle";
                toggle.setAttribute("data-path-key", row.pathKey);
                toggle.setAttribute("aria-expanded", String(structureShown));
                toggle.setAttribute("aria-label", structureShown ? "Collapse" : "Expand");
                toggle.appendChild(dialogChevron(structureShown));
                /**
                 * Toggles this structural branch and notifies the dialog.
                 *
                 * @returns {void} Nothing is returned.
                 */
                toggle.addEventListener("click", function () {
                    expansion.structureOpen[row.pathKey] = !structureShown;
                    notify();
                });
                nodeRow.appendChild(toggle);
            } else {
                const spacer = document.createElement("span");
                spacer.className = "member-system-tree-spacer";
                nodeRow.appendChild(spacer);
            }

            const selectable = canSelect(row) === true;
            const selectButton = document.createElement("button");
            selectButton.type = "button";
            selectButton.className = "member-system-node-button";
            selectButton.setAttribute("data-path-key", row.pathKey);
            if (selectedPathKey && selectedPathKey === row.pathKey) {
                selectButton.classList.add("is-active");
                selectButton.setAttribute("aria-current", "true");
            }
            if (!selectable) {
                selectButton.classList.add("is-not-destination");
                selectButton.setAttribute("aria-disabled", "true");
                if (options && options.disableUnselectable === true) selectButton.disabled = true;
            }
            const unavailableTitle = row.objectType === "member"
                ? (options && options.memberTitle ? options.memberTitle : "Members stay visible and cannot be the destination.")
                : (options && options.headingTitle ? options.headingTitle : "This heading cannot be the destination.");
            const nodeTitle = options && typeof options.nodeTitle === "function"
                ? options.nodeTitle(row, selectable)
                : (!selectable ? unavailableTitle : "");
            if (nodeTitle) {
                selectButton.title = nodeTitle;
                nodeRow.title = nodeTitle;
            }
            const icon = dialogOutlineIcon(row.objectType);
            if (icon) {
                selectButton.appendChild(icon);
            }
            const text = document.createElement("span");
            text.className = "member-tree-node-text";
            text.textContent = options && typeof options.nodeText === "function" ? options.nodeText(row) : row.nodeLabel || "";
            selectButton.appendChild(text);
            /**
             * Selects this row when canSelect allows it.
             *
             * @returns {void} A row that cannot be selected does nothing.
             */
            selectButton.addEventListener("click", function () {
                const allowed = options && typeof options.canSelect === "function" ? options.canSelect(row) === true : selectable;
                if (!allowed || !options || typeof options.onSelect !== "function") {
                    return;
                }
                options.onSelect(row);
            });
            nodeRow.appendChild(selectButton);
            host.appendChild(nodeRow);
            // Relationship detail rows belong to the visible endpoint, independently
            // of the endpoint's structural expansion. Other dialog callers omit this.
            if (options && typeof options.relationshipRows === "function") {
                for (const relationship of options.relationshipRows(row)) {
                    const detail = document.createElement("div");
                    detail.className = "member-relationship-tree-line";
                    detail.style.setProperty("--system-node-level", String(level));
                    detail.textContent = relationship.labelText;
                    detail.title = relationship.labelText;
                    detail.dataset.endpointPathKey = row.pathKey;
                    if (typeof options.relationshipRowKey === "function") {
                        detail.dataset.relationshipPairKey = options.relationshipRowKey(relationship);
                    }
                    host.appendChild(detail);
                }
            }
            if (!structureShown) {
                return;
            }
            if (options && options.inlineMembers === true) {
                /**
                 * Draws each child in map order. The Add Member picker does not add a separate Members row.
                 *
                 * @param {object} child Child row.
                 * @returns {void} Nothing is returned.
                 */
                list.forEach(function (child) {
                    appendRow(child, level + 1);
                });
                return;
            }
            /**
             * Draws one open structural child.
             *
             * @param {object} child Structural child row.
             * @returns {void} Nothing is returned.
             */
            structural.forEach(function (child) {
                appendRow(child, level + 1);
            });
            if (members.length && structural.length) {
                appendMembersToggle(row, members, level + 1);
            } else if (members.length) {
                /**
                 * Draws one member child when the row has no separate member toggle.
                 *
                 * @param {object} child Member row.
                 * @returns {void} Nothing is returned.
                 */
                members.forEach(function (child) {
                    appendRow(child, level + 1);
                });
            }
        }

        const leading = options && options.leadingRows ? options.leadingRows : [];
        /**
         * Keeps a row that has no parent, so it is a root.
         *
         * @param {object} row Map row.
         * @returns {boolean} True when parentPathKey is null or undefined.
         */
        const roots = leading.concat(rows.filter(function (row) {
            return row.parentPathKey == null;
        }));
        if (!roots.length) {
            const empty = document.createElement("p");
            empty.className = "member-add-dialog-tree-empty";
            empty.textContent = options && options.emptyText
                ? options.emptyText
                : "The signed-in account map is not available.";
            host.appendChild(empty);
        } else {
            /**
             * Draws one root row.
             *
             * @param {object} row Root row.
             * @returns {void} Nothing is returned.
             */
            roots.forEach(function (row) {
                appendRow(row, 0);
            });
        }
        host.scrollTop = scrollTop;
        if (!restorePath) {
            return;
        }
        const selector = restoreToggle ? ".member-system-tree-toggle" : ".member-system-node-button";
        const buttons = host.querySelectorAll(selector);
        for (let index = 0; index < buttons.length; index += 1) {
            if (buttons[index].getAttribute("data-path-key") === restorePath) {
                buttons[index].focus();
                break;
            }
        }
    }

    return {
        dialogOutlineIcon: dialogOutlineIcon,
        dialogChevron: dialogChevron,
        createTreeExpansion: createTreeExpansion,
        treeFullyOpen: treeFullyOpen,
        setTreeFullyOpen: setTreeFullyOpen,
        renderDialogTree: renderDialogTree
    };
})();
