/**
 * Member toolbar. It builds the tree toggle, Add menu, Relationship Editor, planned presentation button, and theme button.
 * Add-option icons come from window.PluralBridge.dialogTree.dialogOutlineIcon.
 * The Add menu owns one AbortController. Creating another menu aborts the previous controller.
 * This file does not own destination rules, dialogs, preview maps, or Save paths.
 */

window.PluralBridge = window.PluralBridge || {};

/**
 * Builds the member toolbar and the shared theme button.
 * @returns {object} createMemberToolbar, createThemeToolbarButton, releaseAddMenuHandlers, and setTreeToggleVisible.
 */
window.PluralBridge.memberToolbar = (function () {
    /**
     * Draws a toolbar icon.
     *
     * @param {string} iconName tree, add, addGroup, addMember, expanded, compact, sun, moon, or any other name, which draws the fallback mark.
     * @returns {SVGElement} The icon.
     */
    function createToolbarIcon(iconName) {
        if (iconName === "relationship") {
            const icon = dialogOutlineIcon("relationship");
            if (icon) {
                icon.setAttribute("class", "member-toolbar-icon");
                return icon;
            }
        }
        const svgNamespace = "http://www.w3.org/2000/svg";

        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-toolbar-icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "18");
        svg.setAttribute("height", "18");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");

        const path = document.createElementNS(svgNamespace, "path");
        path.setAttribute("fill", "currentColor");

        if (iconName === "tree") {
            path.setAttribute("d", "M4 3h7v3.5H4V3zm2.6 3.5h1.4V10H6.6V6.5zM6.6 9h5v1.4h-5V9zM11.2 7.2H20v3.6h-8.8V7.2zM6.6 10.4h1.4V15H6.6v-4.6zM6.6 13.8h5v1.4h-5v-1.4zM11.2 12.4H20v3.6h-8.8v-3.6z");
        } else if (iconName === "add") {
            path.setAttribute("d", "M11 4h2v7h7v2h-7v7h-2v-7H4v-2h7V4z");
        } else if (iconName === "addGroup") {
            path.setAttribute("d", "M4 5h6l2 2h8v5h-2V9H6v8h6v2H4V5zm13 8h2v3h3v2h-3v3h-2v-3h-3v-2h3v-3z");
        } else if (iconName === "addMember") {
            path.setAttribute("d", "M9 11a4 4 0 1 1 0-8 4 4 0 0 1 0 8zm0 2c-4 0-7 2-7 5v1h10.5a5.5 5.5 0 0 1 .6-6H9zm8 0h2v3h3v2h-3v3h-2v-3h-3v-2h3v-3z");
        } else if (iconName === "expanded") {
            path.setAttribute("d", "M4 5h16v4H4V5zm0 5.5h16v4H4v-4zM4 16h16v3H4v-3z");
        } else if (iconName === "compact") {
            path.setAttribute("d", "M5 6h14v2H5V6zm0 5h14v2H5v-2zm0 5h14v2H5v-2z");
        } else if (iconName === "sun") {
            path.setAttribute("fill", "none");
            path.setAttribute("stroke", "currentColor");
            path.setAttribute("stroke-width", "1.8");
            path.setAttribute("stroke-linecap", "round");
            path.setAttribute("d", "M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2.5v2.2M12 19.3v2.2M4.8 4.8l1.6 1.6M17.6 17.6l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.8 19.2l1.6-1.6M17.6 6.4l1.6-1.6");
        } else if (iconName === "moon") {
            path.setAttribute("d", "M16.5 3.2a8.2 8.2 0 1 0 4.3 14.8A7 7 0 0 1 16.5 3.2z");
        } else {
            path.setAttribute("d", "M11 10h2v8h-2v-8zm0-4h2v2h-2V6zm1-4a10 10 0 1 0 0 20 10 10 0 0 0 0-20z");
        }

        svg.appendChild(path);
        return svg;
    }

    /**
     * Builds a toolbar button and attaches its click handler when one is supplied.
     *
     * @param {string} iconName Icon passed to createToolbarIcon.
     * @param {string} labelText Visible label.
     * @param {object} options Optional disabled, title, ariaLabel, pressed, and onClick. A disabled button uses the planned title.
     * @returns {HTMLButtonElement} The button.
     */
    function createToolbarButton(iconName, labelText, options) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "member-toolbar-button";

        if (options && options.disabled) {
            button.disabled = true;
            button.title = options.title || labelText + " planned";
        } else if (options && options.title) {
            button.title = options.title;
        }

        if (options && options.ariaLabel) {
            button.setAttribute("aria-label", options.ariaLabel);
        }

        if (options && options.pressed !== undefined) {
            button.setAttribute("aria-pressed", String(options.pressed));
        }

        button.appendChild(createToolbarIcon(iconName));

        const label = document.createElement("span");
        label.className = "member-toolbar-label";
        label.textContent = labelText;

        button.appendChild(label);

        if (options && typeof options.onClick === "function") {
            button.addEventListener("click", options.onClick);
        }

        return button;
    }

    /**
     * Chooses the tree-toggle label.
     *
     * @param {boolean} isVisible True when the tree panel is open.
     * @returns {string} Hide Tree or Show Tree.
     */
    function treeToggleLabel(isVisible) {
        return isVisible ? "Hide Tree" : "Show Tree";
    }

    let addMenuController = null;
    let anchorAddMenu = null;

    /**
     * Aborts the listeners owned by the current Add menu.
     *
     * @returns {void} A missing controller does nothing.
     */
    function releaseAddMenuHandlers() {
        closeAnchorAddMenu();
        anchorAddMenu = null;
        if (addMenuController) {
            addMenuController.abort();
            addMenuController = null;
        }
    }

    function openAnchorAddMenu(opener, x, y, sourcePathKey) {
        return anchorAddMenu ? anchorAddMenu.open(opener, x, y, sourcePathKey) : false;
    }

    function setAddMenuEnabled(enabled) {
        if (anchorAddMenu) anchorAddMenu.setEnabled(enabled);
    }

    function closeAnchorAddMenu() {
        if (anchorAddMenu) anchorAddMenu.close();
    }

    /**
     * Updates the tree toggle to the current panel visibility.
     * The label and icon carry that condition. This command is not a pressed toggle.
     *
     * @param {HTMLButtonElement} button Tree button. A missing button does nothing.
     * @param {boolean} isVisible True when the panel is open.
     * @returns {void} Nothing is returned.
     */
    function setTreeToggleVisible(button, isVisible) {
        if (!button) {
            return;
        }

        const labelText = treeToggleLabel(isVisible);
        const label = button.querySelector(".member-toolbar-label");

        button.removeAttribute("aria-pressed");
        button.setAttribute("aria-label", labelText);
        button.title = labelText;

        if (label) {
            label.textContent = labelText;
        }
    }

    /**
     * Forwards an Add-option icon to the dialog tree module.
     *
     * @param {string} iconType Object type passed to dialogOutlineIcon.
     * @returns {SVGElement|null} The icon from window.PluralBridge.dialogTree.dialogOutlineIcon.
     */
    function dialogOutlineIcon(iconType) {
        return window.PluralBridge.dialogTree.dialogOutlineIcon(iconType);
    }

    function createMenuChevron() {
        const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        chevron.setAttribute("class", "member-toolbar-add-chevron");
        chevron.setAttribute("viewBox", "0 0 24 24");
        chevron.setAttribute("aria-hidden", "true");
        chevron.setAttribute("focusable", "false");
        const chevronPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        chevronPath.setAttribute("d", "M9 5.5 16.5 12 9 18.5");
        chevronPath.setAttribute("fill", "none");
        chevronPath.setAttribute("stroke", "currentColor");
        chevronPath.setAttribute("stroke-width", "1.75");
        chevronPath.setAttribute("stroke-linecap", "round");
        chevronPath.setAttribute("stroke-linejoin", "round");
        chevron.appendChild(chevronPath);
        return chevron;
    }

    /**
     * Builds the Add menu and replaces any previous menu listeners.
     *
     * @param {object} options Callbacks toggleAddMember, toggleAddGroup, toggleAddPlace, and toggleAddSystem. memberActionsEnabled false disables Member.
     * @returns {HTMLDetailsElement} The menu. A missing callback leaves that option disabled.
     */
    function createAddMenu(options) {
        releaseAddMenuHandlers();
        const controller = new AbortController();
        addMenuController = controller;
        const signal = controller.signal;
        let contextOpener = null;
        let contextSourcePathKey = null;
        let addEnabled = true;

        const details = document.createElement("details");
        details.className = "member-toolbar-add-menu";

        const summary = document.createElement("summary");
        summary.className = "member-toolbar-button member-toolbar-add-trigger";
        summary.setAttribute("aria-haspopup", "menu");
        summary.setAttribute("aria-expanded", "false");
        summary.setAttribute("aria-label", "Add item");
        summary.setAttribute("aria-disabled", "false");
        summary.addEventListener("click", function (event) {
            if (!addEnabled) {
                event.preventDefault();
                event.stopPropagation();
            }
        }, { signal: signal });
        summary.appendChild(createToolbarIcon("add"));

        const label = document.createElement("span");
        label.className = "member-toolbar-label";
        label.textContent = "Add item";
        summary.appendChild(label);

        const chevron = createMenuChevron();
        summary.appendChild(chevron);

        const popover = document.createElement("div");
        popover.className = "member-toolbar-add-popover";
        popover.id = "member-toolbar-add-menu";
        popover.setAttribute("role", "menu");
        summary.setAttribute("aria-controls", popover.id);

        /**
         * Builds one Add-menu option.
         *
         * @param {string} labelText Option label.
         * @param {string} iconType Icon name passed to dialogOutlineIcon.
         * @param {boolean} isEnabled False disables the option and marks it planned.
         * @param {function} clickHandler Called when an enabled option is chosen. A missing handler leaves the button without a click.
         * @returns {HTMLButtonElement} The option.
         */
        function createAddOption(labelText, iconType, isEnabled, clickHandler) {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "member-toolbar-add-option";
            button.setAttribute("role", "menuitem");

            const icon = dialogOutlineIcon(iconType);
            if (icon) {
                button.appendChild(icon);
            }

            const label = document.createElement("span");
            label.textContent = labelText;
            button.appendChild(label);

            if (!isEnabled) {
                button.disabled = true;
                button.title = labelText + " planned";
            } else if (typeof clickHandler === "function") {
                /**
                 * Runs the option handler and closes the menu.
                 *
                 * @returns {void} Nothing is returned.
                 */
                button.addEventListener("click", function () {
                    const opener = contextOpener;
                    const sourcePathKey = contextSourcePathKey;
                    if (opener) {
                        closeMenu();
                        // The existing Add callback uses the active element as the dialog opener.
                        if (opener.isConnected && opener.getClientRects().length) {
                            opener.focus({ preventScroll: true });
                        } else {
                            summary.focus({ preventScroll: true });
                        }
                    }
                    clickHandler(opener, sourcePathKey);
                    details.open = false;
                });
            }

            return button;
        }

        const memberAddEnabled = !(options && options.memberActionsEnabled === false);
        /**
         * Opens the member add action when that callback exists.
         *
         * @returns {void} Nothing is returned.
         */
        popover.appendChild(createAddOption("Member", "member", memberAddEnabled, function () {
            if (options && typeof options.toggleAddMember === "function") {
                options.toggleAddMember();
            }
        }));
        const separator = document.createElement("div");
        separator.className = "member-toolbar-add-separator";
        separator.setAttribute("role", "separator");
        popover.appendChild(separator);

        /**
         * Opens the system add action when that callback exists.
         *
         * @returns {void} Nothing is returned.
         */
        popover.appendChild(createAddOption("System", "system", Boolean(options && typeof options.toggleAddSystem === "function"), function () {
            if (options && typeof options.toggleAddSystem === "function") {
                options.toggleAddSystem();
            }
        }));
        /**
         * Opens the group add action when that callback exists.
         *
         * @returns {void} Nothing is returned.
         */
        popover.appendChild(createAddOption("Group", "group", Boolean(options && typeof options.toggleAddGroup === "function"), function () {
            if (options && typeof options.toggleAddGroup === "function") {
                options.toggleAddGroup();
            }
        }));
        /**
         * Opens the place add action when that callback exists.
         *
         * @returns {void} Nothing is returned.
         */
        popover.appendChild(createAddOption("Place", "place", Boolean(options && typeof options.toggleAddPlace === "function"), function () {
            if (options && typeof options.toggleAddPlace === "function") {
                options.toggleAddPlace();
            }
        }));

        const relationshipSeparator = document.createElement("div");
        relationshipSeparator.className = "member-toolbar-add-separator";
        relationshipSeparator.setAttribute("role", "separator");
        const relationshipItem = createAddOption("Edit relationships", "relationship",
            Boolean(options && typeof options.toggleAddRelationship === "function"), function (opener, sourcePathKey) {
                window.PluralBridge.members.openAddMemberDialog({
                    opener: opener,
                    mode: "relationship",
                    sourcePathKey: sourcePathKey
                });
            });
        const deleteSeparator = document.createElement("div");
        deleteSeparator.className = "member-toolbar-add-separator";
        deleteSeparator.setAttribute("role", "separator");

        const deleteItem = document.createElement("button");
        deleteItem.type = "button";
        deleteItem.className = "member-tree-context-menu-item";
        deleteItem.setAttribute("role", "menuitem");
        deleteItem.disabled = true;
        deleteItem.title = "Anchor deletion is not implemented yet.";
        deleteItem.appendChild(dialogOutlineIcon("delete"));
        const deleteLabel = document.createElement("span");
        deleteLabel.textContent = "Delete";
        deleteItem.appendChild(deleteLabel);

        details.appendChild(summary);
        details.appendChild(popover);

        /**
         * Copies the menu open state into aria-expanded.
         *
         * @returns {void} Nothing is returned.
         */
        function syncExpanded() {
            if (!addEnabled && details.open) details.open = false;
            summary.setAttribute("aria-expanded", details.open ? "true" : "false");
            if (!details.open) clearContextPlacement();
        }

        function clearContextPlacement() {
            contextOpener = null;
            contextSourcePathKey = null;
            relationshipSeparator.remove();
            relationshipItem.remove();
            deleteSeparator.remove();
            deleteItem.remove();
            popover.style.removeProperty("position");
            popover.style.removeProperty("left");
            popover.style.removeProperty("top");
        }

        // Open the existing toolbar popover at the selected anchor's pointer/keyboard location.
        function openAtAnchor(opener, x, y, sourcePathKey) {
            if (!addEnabled || signal.aborted || !details.isConnected || !opener.isConnected) return false;

            contextOpener = opener;
            contextSourcePathKey = sourcePathKey;
            popover.appendChild(relationshipSeparator);
            popover.appendChild(relationshipItem);
            popover.appendChild(deleteSeparator);
            popover.appendChild(deleteItem);
            popover.style.position = "fixed";
            popover.style.left = "0px";
            popover.style.top = "0px";
            details.open = true;
            syncExpanded();
            popover.style.left = Math.max(4, Math.min(x, window.innerWidth - popover.offsetWidth - 4)) + "px";
            popover.style.top = Math.max(4, Math.min(y, window.innerHeight - popover.offsetHeight - 4)) + "px";

            const first = popover.querySelector(".member-toolbar-add-option:not(:disabled)");
            (first || summary).focus({ preventScroll: true });
            return true;
        }

        function closeContextMenu() {
            if (contextOpener) closeMenu();
        }
        function setEnabled(enabled) {
            addEnabled = enabled === true;
            summary.setAttribute("aria-disabled", String(!addEnabled));
            summary.tabIndex = addEnabled ? 0 : -1;
            if (!addEnabled) closeMenu();
        }
        anchorAddMenu = { open: openAtAnchor, close: closeContextMenu, setEnabled: setEnabled };

        /**
         * Closes the Add menu when it is open.
         *
         * @returns {void} Nothing is returned.
         */
        function closeMenu() {
            if (details.open) {
                details.open = false;
            }
            syncExpanded();
        }

        details.addEventListener("toggle", syncExpanded, { signal: signal });

        /**
         * Closes the menu after focus leaves it.
         *
         * @returns {void} The check waits one turn so the new focus is known.
         */
        details.addEventListener("focusout", function () {
            /**
             * Closes the menu unless focus is still inside it or the menu was aborted.
             *
             * @returns {void} Nothing is returned.
             */
            window.setTimeout(function () {
                if (signal.aborted || !details.isConnected || !details.open) {
                    return;
                }

                const active = document.activeElement;
                if (active && details.contains(active)) {
                    return;
                }

                closeMenu();
            }, 0);
        }, { signal: signal });

        /**
         * Moves through the menu from the keyboard. Escape closes it and returns to Add item.
         *
         * @param {KeyboardEvent} event Key pressed while the menu or its trigger has focus.
         * @returns {void} Other keys are left to the browser.
         */
        details.addEventListener("keydown", function (event) {
            if (!addEnabled && (event.key === "Enter" || event.key === " ")) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            if (event.key === "Escape" && details.open) {
                event.preventDefault();
                event.stopPropagation();
                const opener = contextOpener || summary;
                closeMenu();
                if (opener.isConnected && opener.getClientRects().length) {
                    opener.focus({ preventScroll: true });
                } else {
                    summary.focus({ preventScroll: true });
                }
                return;
            }

            if (!details.open || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) {
                return;
            }

            const items = Array.prototype.filter.call(
                popover.querySelectorAll(".member-toolbar-add-option"),
                function (button) {
                    return !button.disabled;
                }
            );
            if (items.length === 0) {
                return;
            }

            const index = items.indexOf(document.activeElement);
            const next = event.key === "ArrowDown"
                ? items[index < 0 ? 0 : (index + 1) % items.length]
                : items[index < 0 ? items.length - 1 : (index - 1 + items.length) % items.length];
            event.preventDefault();
            next.focus();
        }, { signal: signal });

        /**
         * Closes the menu on a pointer outside it, and releases its listeners after it leaves the document.
         *
         * @param {PointerEvent} event Document pointerdown.
         * @returns {void} Nothing is returned.
         */
        document.addEventListener("pointerdown", function (event) {
            if (!details.isConnected) {
                releaseAddMenuHandlers();
                return;
            }

            if (details.contains(event.target)) {
                return;
            }

            closeMenu();
        }, { capture: true, signal: signal });

        window.addEventListener("resize", closeContextMenu, { signal: signal });
        window.addEventListener("scroll", closeContextMenu, { capture: true, signal: signal });
        window.addEventListener("blur", closeContextMenu, { signal: signal });

        return details;
    }

    /** Builds the Relationships dropdown using the existing toolbar menu styles. */
    function createRelationshipMenu(options, addMenu, signal) {
        const details = document.createElement("details");
        details.className = "member-toolbar-relationships-menu";
        const summary = document.createElement("summary");
        summary.className = "member-toolbar-button member-toolbar-add-trigger";
        summary.setAttribute("aria-expanded", "false");
        summary.setAttribute("aria-controls", "member-toolbar-relationships-menu");
        const label = document.createElement("span");
        label.className = "member-toolbar-label";
        label.textContent = "Relationships";
        summary.appendChild(label);
        summary.appendChild(createMenuChevron());

        const popover = document.createElement("div");
        popover.className = "member-toolbar-add-popover";
        popover.id = "member-toolbar-relationships-menu";

        function createDirectionFilter(text, direction) {
            const row = document.createElement("label");
            row.className = "member-toolbar-relationship-filter";
            row.title = "Relationship direction filtering is not implemented yet.";
            const checkbox = document.createElement("input");
            checkbox.type = "checkbox";
            checkbox.checked = true;
            const change = options && options.onRelationshipDirection;
            checkbox.disabled = typeof change !== "function";
            if (!checkbox.disabled) {
                row.title = "";
                checkbox.dataset.direction = direction;
                checkbox.addEventListener("change", () => change(direction, checkbox.checked), { signal });
            }
            row.appendChild(checkbox);
            const textLabel = document.createElement("span");
            textLabel.textContent = text;
            row.appendChild(textLabel);
            return row;
        }
        popover.appendChild(createDirectionFilter("My relationships (me -> ?)", "outgoing"));
        popover.appendChild(createDirectionFilter("Relationships to me (me <- ?)", "incoming"));

        const separator = document.createElement("div");
        separator.className = "member-toolbar-add-separator";
        separator.setAttribute("role", "separator");
        popover.appendChild(separator);

        const editor = document.createElement("button");
        editor.type = "button";
        editor.className = "member-toolbar-add-option";
        editor.disabled = !(options && typeof options.toggleAddRelationship === "function");
        editor.appendChild(dialogOutlineIcon("relationship"));
        const editorLabel = document.createElement("span");
        editorLabel.textContent = "Editor";
        editor.appendChild(editorLabel);
        editor.addEventListener("click", function () {
            if (editor.disabled) return;
            closeMenu();
            // Retain the persistent trigger as the existing editor's opener.
            summary.focus();
            options.toggleAddRelationship();
        }, { signal: signal });
        popover.appendChild(editor);
        details.appendChild(summary);
        details.appendChild(popover);

        function syncExpanded() {
            summary.setAttribute("aria-expanded", String(details.open));
            if (details.open) {
                addMenu.open = false;
                closeAnchorAddMenu();
            }
        }
        function closeMenu() {
            details.open = false;
            syncExpanded();
        }
        details.addEventListener("toggle", syncExpanded, { signal: signal });
        details.addEventListener("keydown", function (event) {
            if (event.key === "Escape" && details.open) {
                event.preventDefault();
                event.stopPropagation();
                closeMenu();
                summary.focus();
            }
        }, { signal: signal });
        details.addEventListener("focusout", function () {
            window.setTimeout(function () {
                if (!signal.aborted && details.open && !details.contains(document.activeElement)) closeMenu();
            }, 0);
        }, { signal: signal });
        document.addEventListener("pointerdown", function (event) {
            if (!details.contains(event.target)) closeMenu();
        }, { capture: true, signal: signal });
        signal.addEventListener("abort", closeMenu, { once: true });
        return details;
    }

    /**
     * Builds the theme button used by the member toolbar and other full-page toolbars.
     * It reads and toggles window.PluralBridge.theme, and repaints when that theme changes.
     * @returns {HTMLButtonElement} The button. A missing theme reader is treated as dark.
     */
    function createThemeToolbarButton() {
        const themeButton = createToolbarButton("moon", "Dark", {
            /**
             * Switches the theme when window.PluralBridge.theme.toggle exists.
             * @returns {void} Nothing is returned.
             */
            onClick: function () {
                if (window.PluralBridge.theme && typeof window.PluralBridge.theme.toggle === "function") {
                    window.PluralBridge.theme.toggle();
                }
            }
        });
        themeButton.classList.add("member-toolbar-theme");

        /**
         * Paints the theme button for the active light or dark theme.
         * @returns {void} A missing theme reader is treated as dark.
         */
        function paintThemeButton() {
            const active = window.PluralBridge.theme && typeof window.PluralBridge.theme.get === "function"
                ? window.PluralBridge.theme.get()
                : "dark";
            const isLight = active === "light";
            const label = themeButton.querySelector(".member-toolbar-label");
            const icon = themeButton.querySelector(".member-toolbar-icon");
            const nextIcon = createToolbarIcon(isLight ? "moon" : "sun");
            const action = isLight ? "Switch to dark theme" : "Switch to light theme";
            if (icon) {
                icon.replaceWith(nextIcon);
            } else {
                themeButton.insertBefore(nextIcon, label);
            }
            if (label) {
                label.textContent = isLight ? "Dark" : "Light";
            }
            themeButton.setAttribute("aria-label", action);
            themeButton.title = action;
        }

        paintThemeButton();
        if (window.PluralBridge.theme && typeof window.PluralBridge.theme.subscribe === "function") {
            /**
             * Placeholder unsubscribe used until the theme subscription returns the real one.
             * @returns {void} Nothing is returned.
             */
            let unsubscribe = function () { };
            /**
             * Repaints the theme button, and unsubscribes after the button leaves the document.
             * @returns {void} Nothing is returned.
             */
            unsubscribe = window.PluralBridge.theme.subscribe(function () {
                if (!themeButton.isConnected) {
                    unsubscribe();
                    return;
                }
                paintThemeButton();
            });
        }

        return themeButton;
    }

    function createMembersSettingsButton(options) {
        let settingsDialog = null;
        let checkbox = null;
        const settingsButton = document.createElement("button");
        settingsButton.type = "button";
        settingsButton.className = "member-toolbar-settings";
        settingsButton.setAttribute("aria-label", "Members settings");
        settingsButton.setAttribute("aria-haspopup", "dialog");
        settingsButton.title = "Settings";
        const gear = document.createElementNS("http://www.w3.org/2000/svg", "svg");
        gear.setAttribute("class", "member-toolbar-settings-icon");
        gear.setAttribute("viewBox", "0 0 24 24");
        gear.setAttribute("aria-hidden", "true");
        gear.setAttribute("focusable", "false");
        const gearPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
        const teeth = [];
        for (let tooth = 0; tooth < 8; tooth += 1) {
            [-17, -10, 10, 17].forEach(function (offset, index) {
                const angle = (tooth * 45 + offset) * Math.PI / 180;
                const radius = index === 0 || index === 3 ? 7.5 : 10;
                teeth.push((12 + radius * Math.cos(angle)).toFixed(2) + " " + (12 + radius * Math.sin(angle)).toFixed(2));
            });
        }
        gearPath.setAttribute("d", "M" + teeth.join("L") + "Z M15.5 12a3.5 3.5 0 1 0-7 0a3.5 3.5 0 1 0 7 0Z");
        gearPath.setAttribute("fill", "currentColor");
        gearPath.setAttribute("fill-rule", "evenodd");
        gear.appendChild(gearPath);
        settingsButton.appendChild(gear);
        settingsButton.addEventListener("click", function () {
            if (!settingsDialog) {
                settingsDialog = document.createElement("dialog");
                settingsDialog.className = "member-tree-settings-dialog";
                settingsDialog.setAttribute("aria-label", "Settings");
                const dialogHeader = document.createElement("header");
                dialogHeader.className = "member-tree-settings-dialog-heading";
                const title = document.createElement("h2");
                title.className = "member-tree-settings-dialog-title";
                title.textContent = "Settings";
                const close = document.createElement("button");
                close.type = "button";
                close.className = "member-tree-settings-dialog-close";
                close.setAttribute("aria-label", "Close");
                close.textContent = "×";
                close.addEventListener("click", function () { settingsDialog.close(); });
                dialogHeader.appendChild(title);
                dialogHeader.appendChild(close);
                const setting = document.createElement("label");
                setting.className = "member-tree-settings-option";
                const text = document.createElement("span");
                text.textContent = "Show archived members in members list";
                checkbox = document.createElement("input");
                checkbox.type = "checkbox";
                checkbox.autofocus = true;
                checkbox.addEventListener("change", function () {
                    options.setShowArchived(checkbox.checked);
                });
                setting.appendChild(text);
                setting.appendChild(checkbox);
                settingsDialog.appendChild(dialogHeader);
                settingsDialog.appendChild(setting);
                settingsDialog.addEventListener("close", function () {
                    if (settingsButton.isConnected) settingsButton.focus({ preventScroll: true });
                });
                // The toolbar owns this dialog independently of tree visibility.
                settingsButton.closest(".member-toolbar").appendChild(settingsDialog);
            }
            checkbox.checked = options.getShowArchived();
            if (!settingsDialog.open) settingsDialog.showModal();
        });
        return settingsButton;
    }

    function createNavigatorHeader(options) {
        const header = document.createElement("div");
        header.className = "member-systems-header";

        const heading = document.createElement("h3");
        heading.className = "member-systems-title";
        heading.textContent = "Plural map navigator";

        function createPinIcon(isPinned) {
            const svgNamespace = "http://www.w3.org/2000/svg";
            const svg = document.createElementNS(svgNamespace, "svg");
            svg.setAttribute("class", "member-systems-pin-icon");
            svg.setAttribute("viewBox", "0 0 24 24");
            svg.setAttribute("aria-hidden", "true");
            svg.setAttribute("focusable", "false");

            if (!isPinned) {
                svg.classList.add("is-unpinned");
            }

            const path = document.createElementNS(svgNamespace, "path");
            path.setAttribute("fill", "currentColor");
            path.setAttribute("d", "M16 3c.6 0 1 .4 1 1v1.5l1.7 1.7c.4.4.4 1 0 1.4L17 10.3V14l2 2v1H13v4l-1 1-1-1v-4H5v-1l2-2v-3.7L5.3 8.6a1 1 0 0 1 0-1.4L7 5.5V4c0-.6.4-1 1-1h8z");
            svg.appendChild(path);

            return svg;
        }

        const pinButton = document.createElement("button");
        pinButton.type = "button";
        pinButton.className = "member-systems-pin-button";
        pinButton.setAttribute("aria-pressed", String(options.pinned));
        pinButton.setAttribute("aria-label", options.pinned ? "Unpin panel" : "Pin panel");
        pinButton.title = options.pinned ? "Unpin panel" : "Pin panel";
        pinButton.appendChild(createPinIcon(options.pinned));

        pinButton.addEventListener("click", options.onPin);
        
        header.appendChild(heading);

        const headerActions = document.createElement("div");
        headerActions.className = "member-systems-header-actions";

        if (typeof options.onExpandAll === "function") {
            const expandAllButton = document.createElement("button");
            expandAllButton.type = "button";
            expandAllButton.className = "member-systems-expand-all";
            expandAllButton.setAttribute("aria-label", "Expand all");
            expandAllButton.title = "Expand all";
            const initialIcon = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            initialIcon.setAttribute("class", "member-tree-chevron");
            initialIcon.setAttribute("viewBox", "0 0 24 24");
            initialIcon.setAttribute("aria-hidden", "true");
            initialIcon.setAttribute("focusable", "false");
            const initialPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
            initialPath.setAttribute("d", "M9 5.5 16.5 12 9 18.5");
            initialPath.setAttribute("fill", "none");
            initialPath.setAttribute("stroke", "currentColor");
            initialPath.setAttribute("stroke-width", "1.75");
            initialPath.setAttribute("stroke-linecap", "round");
            initialPath.setAttribute("stroke-linejoin", "round");
            initialIcon.appendChild(initialPath);
            expandAllButton.appendChild(initialIcon);
            expandAllButton.addEventListener("click", options.onExpandAll);
            headerActions.appendChild(expandAllButton);
        }

        headerActions.appendChild(pinButton);
        header.appendChild(headerActions);
        return header;

    }

    /**
     * Builds the member toolbar, including Settings, the tree toggle, Add menu, Relationship Editor, planned presentation button, and theme button.
     *
     * @param {object} options Optional settingsButton, isSystemPanelOpen, and the Add-menu callbacks. toggleSystemPanel runs from the tree button.
     * @returns {HTMLDivElement} The toolbar.
     */
    function createMemberToolbar(options) {
        const toolbar = document.createElement("div");
        toolbar.className = "member-toolbar";
        toolbar.setAttribute("aria-label", "Member toolbar");

        const primaryGroup = document.createElement("div");
        primaryGroup.className = "member-toolbar-group";
        if (options && options.settingsButton) {
            primaryGroup.appendChild(options.settingsButton);
        }

        const viewGroup = document.createElement("div");
        viewGroup.className = "member-toolbar-group member-toolbar-view-group";

        const treeVisible = options && options.isSystemPanelOpen === true;
        const treeButton = createToolbarButton("tree", treeToggleLabel(treeVisible), {
            title: treeToggleLabel(treeVisible),
            ariaLabel: treeToggleLabel(treeVisible),
            /**
             * Toggles the system panel when that callback exists.
             *
             * @returns {void} Nothing is returned.
             */
            onClick: function () {
                if (options && typeof options.toggleSystemPanel === "function") {
                    options.toggleSystemPanel();
                }
            }
        });
        treeButton.classList.add("member-toolbar-tree-toggle");
        primaryGroup.appendChild(treeButton);

        const addMenu = createAddMenu(options);
        primaryGroup.appendChild(addMenu);

        const relationshipMenu = createRelationshipMenu(options, addMenu, addMenuController.signal);
        primaryGroup.appendChild(relationshipMenu);

        const presentation = "expanded";
        const presentationButton = createToolbarButton(
            presentation === "compact" ? "compact" : "expanded",
            presentation === "compact" ? "Compact" : "Expanded",
            {
                disabled: true,
                title: "Card presentation switching is planned"
            }
        );
        presentationButton.classList.add("member-toolbar-presentation");
        viewGroup.appendChild(presentationButton);

        viewGroup.appendChild(createThemeToolbarButton());

        toolbar.appendChild(primaryGroup);
        toolbar.appendChild(viewGroup);

        return toolbar;
    }

    return {
        createMemberToolbar: createMemberToolbar,
        createMembersSettingsButton: createMembersSettingsButton,
        createNavigatorHeader: createNavigatorHeader,
        createThemeToolbarButton: createThemeToolbarButton,
        releaseAddMenuHandlers: releaseAddMenuHandlers,
        openAnchorAddMenu: openAnchorAddMenu,
        closeAnchorAddMenu: closeAnchorAddMenu,
        setAddMenuEnabled: setAddMenuEnabled,
        setTreeToggleVisible: setTreeToggleVisible
    };
})();
