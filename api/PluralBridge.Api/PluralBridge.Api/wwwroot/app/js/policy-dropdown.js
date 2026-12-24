/**
 * Policy dropdown. It paints a visibility, permission, or relationship-type menu and the inheritance hint.
 * This file does not own account state, preview maps, custom relationship types, the dialog slot, or Save paths.
 * Callers pass choices, getValue, and setValue. members.js forwards the three public functions.
 */

window.PluralBridge = window.PluralBridge || {};

/**
 * Builds policy menus and inheritance hints.
 * Choices and the current value stay with the caller.
 * @returns {{createPolicyDropdown: function(object): object, policyChoices: function(string, boolean): Array<object>, paintInheritanceHint: function(HTMLElement, boolean, string): void}} The policy dropdown API.
 */
window.PluralBridge.policyDropdown = (function () {
    /**
     * Shows or hides an inheritance hint.
     *
     * @param {HTMLElement} hint Hint element.
     * @param {boolean} show True only shows the hint when sourceName is also present.
     * @param {string} sourceName Name of the source the value inherits from.
     * @returns {void} Nothing is returned.
     */
    function paintInheritanceHint(hint, show, sourceName) {
        hint.textContent = sourceName ? "Inherited from " + sourceName : "\u00a0";
        const visible = Boolean(show && sourceName);
        hint.classList.toggle("is-quiet", !visible);
        hint.setAttribute("aria-hidden", visible ? "false" : "true");
    }

    /**
     * Builds visibility or permission choices.
     *
     * @param {string} kind permission returns the permission list. Any other kind returns the visibility list.
     * @param {boolean} includeUnset True adds Not set as the first choice.
     * @returns {Array<object>} The choices. Selected people is present and disabled.
     */
    function policyChoices(kind, includeUnset) {
        const choices = [];
        if (includeUnset) {
            choices.push({ id: "", label: "Not set", icon: "unset", disabled: false });
        }
        if (kind === "permission") {
            choices.push(
                { id: "inherit", label: "Inherit", icon: "inherit", disabled: false },
                { id: "viewer", label: "Viewer", icon: "viewer", disabled: false },
                { id: "editor", label: "Editor", icon: "editor", disabled: false },
                { id: "manager", label: "Manager", icon: "manager", disabled: false },
                { id: "owner", label: "Owner", icon: "owner", disabled: false }
            );
            return choices;
        }

        choices.push(
            { id: "inherit", label: "Inherit", icon: "inherit", disabled: false },
            { id: "1", label: "Only you", icon: "only-you", disabled: false },
            { id: "2", label: "Trusted friends", icon: "trusted", disabled: false },
            { id: "3", label: "All friends", icon: "all-friends", disabled: false },
            { id: "4", label: "Selected people", icon: "trusted", disabled: true }
        );
        return choices;
    }

    /**
     * Draws a policy or relationship icon.
     *
     * @param {string} kind inherit, viewer, editor, manager, owner, only-you, trusted, all-friends, link, or any other kind, which draws the unset mark.
     * @returns {SVGElement} The icon.
     */
    function policyOutlineIcon(kind) {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "member-sharing-icon");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "20");
        svg.setAttribute("height", "20");
        svg.setAttribute("fill", "none");
        svg.setAttribute("stroke", "currentColor");
        svg.setAttribute("stroke-width", "1.8");
        svg.setAttribute("stroke-linecap", "round");
        svg.setAttribute("stroke-linejoin", "round");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");

        /**
         * Appends one SVG shape to the policy icon.
         *
         * @param {string} tagName SVG element name.
         * @param {object} attributes Attribute names and values.
         * @returns {void} Nothing is returned.
         */
        function addShape(tagName, attributes) {
            const node = document.createElementNS(svgNamespace, tagName);
            /**
             * Copies one attribute onto the policy shape.
             *
             * @param {string} name Attribute name.
             * @returns {void} Nothing is returned.
             */
            Object.keys(attributes).forEach(function (name) {
                node.setAttribute(name, attributes[name]);
            });
            svg.appendChild(node);
        }

        if (kind === "inherit") {
            addShape("path", { d: "M7 7h8a4 4 0 0 1 0 8H9" });
            addShape("path", { d: "M11 13 8 16l3 3" });
        } else if (kind === "viewer") {
            addShape("path", { d: "M2 12s3.5-6 10-6 10 6 10 6-3.5 6-10 6S2 12 2 12z" });
            addShape("circle", { cx: "12", cy: "12", r: "3" });
        } else if (kind === "editor") {
            addShape("path", { d: "M4 20h4l10.5-10.5a2.1 2.1 0 0 0-3-3L5 17v3z" });
            addShape("path", { d: "M13.5 6.5l3 3" });
        } else if (kind === "manager") {
            addShape("path", { d: "M12 3 5 6v5c0 4.2 2.8 7.2 7 8.5 4.2-1.3 7-4.3 7-8.5V6l-7-3z" });
            addShape("path", { d: "M9 12l2 2 4-4" });
        } else if (kind === "owner") {
            addShape("path", { d: "M12 3.5 14.2 8l4.8.7-3.5 3.4.8 4.9L12 14.8 7.7 17l.8-4.9L5 8.7 9.8 8 12 3.5z" });
        } else if (kind === "only-you") {
            addShape("path", { d: "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2" });
            addShape("circle", { cx: "12", cy: "7", r: "4" });
        } else if (kind === "trusted") {
            addShape("path", { d: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2" });
            addShape("circle", { cx: "9", cy: "7", r: "4" });
            addShape("path", { d: "M22 21v-2a4 4 0 0 0-3-3.87" });
            addShape("path", { d: "M16 3.13a4 4 0 0 1 0 7.75" });
        } else if (kind === "all-friends") {
            addShape("path", { d: "M8.59 13.51 15.42 17.49" });
            addShape("path", { d: "M15.41 6.51 8.59 10.49" });
            addShape("circle", { cx: "18", cy: "5", r: "3" });
            addShape("circle", { cx: "6", cy: "12", r: "3" });
            addShape("circle", { cx: "18", cy: "19", r: "3" });
        } else if (kind === "link") {
            addShape("path", { d: "M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" });
            addShape("path", { d: "M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" });
        } else {
            addShape("circle", { cx: "12", cy: "12", r: "9" });
            addShape("path", { d: "M8 12h8" });
        }

        return svg;
    }

    /**
     * Chooses an icon kind from a choice's icon or id.
     *
     * @param {object} choice Choice with an optional icon and id.
     * @returns {string} The icon kind. An unrecognized id returns unset.
     */
    function policyIconKind(choice) {
        if (choice && choice.icon) {
            return choice.icon;
        }
        const id = choice && choice.id ? String(choice.id) : "";
        if (id === "1") {
            return "only-you";
        }
        if (id === "2") {
            return "trusted";
        }
        if (id === "3") {
            return "all-friends";
        }
        if (id === "4") {
            return "trusted";
        }
        if (
            id === "parent" ||
            id === "sibling" ||
            id === "related" ||
            id === "associated" ||
            id === "subsystem" ||
            id === "evolving" ||
            id.indexOf("custom:") === 0
        ) {
            return "link";
        }
        return "unset";
    }

    /**
     * Draws the policy-menu chevron.
     *
     * @param {boolean} open True adds the open class.
     * @returns {HTMLSpanElement} The chevron.
     */
    function policyChevron(open) {
        const svgNamespace = "http://www.w3.org/2000/svg";
        const chevron = document.createElement("span");
        chevron.className = "member-sharing-chevron" + (open ? " is-open" : "");
        chevron.setAttribute("aria-hidden", "true");
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("width", "16");
        svg.setAttribute("height", "16");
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
        chevron.appendChild(svg);
        return chevron;
    }

    /**
     * Builds a policy dropdown bound to getValue and setValue.
     *
     * @param {object} options label, choices, getValue, and setValue. A missing choices list is empty.
     * @returns {object} root and refresh. refresh repaints the button from getValue.
     */
    function createPolicyDropdown(options) {
        const choices = options && options.choices ? options.choices : [];
        const root = document.createElement("div");
        root.className = "member-policy-control";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "member-policy-button";
        button.setAttribute("aria-haspopup", "listbox");
        button.setAttribute("aria-expanded", "false");
        const value = document.createElement("span");
        value.className = "member-policy-value";
        const list = document.createElement("div");
        list.className = "member-policy-list member-sharing-list";
        list.setAttribute("role", "listbox");
        list.hidden = true;
        const listId = "member-policy-" + Math.random().toString(36).slice(2);
        list.id = listId;
        button.setAttribute("aria-controls", listId);
        let optionsEls = [];

        /**
         * Finds the choice matching the current value.
         *
         * @returns {object} The matching choice, or the first choice, or a Not set fallback when the list is empty.
         */
        function currentChoice() {
            const current = options && typeof options.getValue === "function" ? String(options.getValue() || "") : "";
            for (let index = 0; index < choices.length; index += 1) {
                if (choices[index].id === current) {
                    return choices[index];
                }
            }
            return choices[0] || { id: "", label: "Not set", disabled: false };
        }

        /**
         * Repaints the policy button and rebuilds its option list.
         *
         * @returns {void} Nothing is returned.
         */
        function paint() {
            const choice = currentChoice();
            value.textContent = choice.label;
            const accessible = (options && options.label ? options.label + ": " : "") + choice.label;
            button.setAttribute("aria-label", accessible);
            button.title = accessible;
            list.replaceChildren();
            /**
             * Builds one policy option.
             *
             * @param {object} item Choice id, label, and disabled.
             * @param {number} index Option index.
             * @returns {HTMLDivElement} The option.
             */
            optionsEls = choices.map(function (item, index) {
                const option = document.createElement("div");
                option.className = "member-sharing-option";
                option.setAttribute("role", "option");
                option.tabIndex = -1;
                option.id = listId + "-option-" + index;
                option.dataset.policyId = item.id;
                if (item.disabled) {
                    option.setAttribute("aria-disabled", "true");
                }
                option.appendChild(policyOutlineIcon(policyIconKind(item)));
                const optionLabel = document.createElement("span");
                optionLabel.textContent = item.label;
                option.appendChild(optionLabel);
                if (item.custom) {
                    const badge = document.createElement("span");
                    badge.className = "member-policy-custom";
                    badge.textContent = "Custom";
                    option.appendChild(badge);
                }
                const selected = item.id === choice.id;
                option.setAttribute("aria-selected", selected ? "true" : "false");
                option.classList.toggle("is-current", selected);
                list.appendChild(option);
                return option;
            });
            if (options && options.layout === "section") {
                const heading = document.createElement("span");
                heading.className = "member-header-menu-heading";
                const headingText = document.createElement("span");
                headingText.textContent = options.heading || "Permissions:";
                heading.appendChild(headingText);
                heading.appendChild(policyChevron(!list.hidden));
                const note = document.createElement("span");
                note.className = "member-header-menu-note";
                note.textContent = options.note || "";
                button.classList.add("member-header-menu");
                button.replaceChildren(heading, note, value);
            } else {
                button.replaceChildren(policyOutlineIcon(policyIconKind(choice)), value, policyChevron(!list.hidden));
            }
        }

        /**
         * Places the open policy list under the button, or above it when there is no room.
         *
         * @returns {void} Nothing is returned.
         */
        function place() {
            const rect = button.getBoundingClientRect();
            const maxWidth = Math.max(180, window.innerWidth - 16);
            list.style.minWidth = "180px";
            list.style.maxWidth = maxWidth + "px";
            list.style.width = Math.min(maxWidth, Math.max(rect.width, 180)) + "px";
            const listWidth = list.offsetWidth;
            const height = list.offsetHeight;
            let left = rect.left;
            if (left + listWidth > window.innerWidth - 8) {
                left = window.innerWidth - listWidth - 8;
            }
            left = Math.max(8, left);
            let top = rect.bottom + 4;
            if (top + height > window.innerHeight - 8) {
                top = Math.max(8, rect.top - height - 4);
            }
            list.style.left = left + "px";
            list.style.top = top + "px";
        }

        /**
         * Opens or closes the policy list.
         *
         * @param {boolean} open True opens the list and focuses the selected option.
         * @returns {void} Nothing is returned.
         */
        function setOpen(open) {
            list.hidden = !open;
            button.setAttribute("aria-expanded", open ? "true" : "false");
            paint();
            if (!open) {
                return;
            }
            /**
             * Finds the option that should receive focus.
             *
             * @param {HTMLElement} option Option element.
             * @returns {boolean} True when the option is selected.
             */
            const selected = optionsEls.findIndex(function (option) {
                return option.getAttribute("aria-selected") === "true";
            });
            const index = selected < 0 ? 0 : selected;
            optionsEls[index].focus();
            place();
        }

        /**
         * Stores the chosen policy value and closes the list.
         *
         * @param {HTMLElement} option Chosen option. A missing or disabled option only closes the list.
         * @returns {void} setValue receives the option id.
         */
        function choose(option) {
            if (!option || option.getAttribute("aria-disabled") === "true") {
                setOpen(false);
                button.focus();
                return;
            }
            if (options && typeof options.setValue === "function") {
                options.setValue(option.dataset.policyId || "");
            }
            setOpen(false);
            button.focus();
        }

        /**
         * Stops a policy event from reaching the surrounding dialog or card.
         *
         * @param {Event} event Event to cancel and stop.
         * @returns {void} Nothing is returned.
         */
        function keepLocal(event) {
            event.preventDefault();
            event.stopPropagation();
        }
        /**
         * Stops a policy pointerdown from reaching the surrounding control.
         *
         * @param {MouseEvent} event Pointerdown on the policy root.
         * @returns {void} Nothing is returned.
         */
        root.addEventListener("mousedown", function (event) {
            event.stopPropagation();
        });
        /**
         * Stops a policy click from reaching the surrounding control.
         *
         * @param {MouseEvent} event Click on the policy root.
         * @returns {void} Nothing is returned.
         */
        root.addEventListener("click", function (event) {
            event.stopPropagation();
        });
        /**
         * Toggles the policy list.
         *
         * @param {MouseEvent} event Click on the policy button.
         * @returns {void} Nothing is returned.
         */
        button.addEventListener("click", function (event) {
            keepLocal(event);
            setOpen(list.hidden);
        });
        /**
         * Opens the policy list from ArrowDown, Enter, or Space.
         *
         * @param {KeyboardEvent} event Keydown on the policy button.
         * @returns {void} Nothing is returned.
         */
        button.addEventListener("keydown", function (event) {
            if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                event.stopPropagation();
                setOpen(true);
            }
        });
        /**
         * Keeps a list pointerdown from moving focus before the click chooses an option.
         *
         * @param {MouseEvent} event Pointerdown in the list.
         * @returns {void} Nothing is returned.
         */
        list.addEventListener("mousedown", function (event) {
            event.preventDefault();
            event.stopPropagation();
        });
        /**
         * Moves, chooses, or closes the policy list from the keyboard.
         *
         * @param {KeyboardEvent} event ArrowUp, ArrowDown, Enter, Space, and Escape.
         * @returns {void} Nothing is returned.
         */
        list.addEventListener("keydown", function (event) {
            event.stopPropagation();
            /**
             * Finds the index of the focused policy option.
             *
             * @param {HTMLElement} option Option element.
             * @returns {boolean} True when the option is the active element.
             */
            const current = optionsEls.findIndex(function (option) {
                return option === document.activeElement;
            });
            if (event.key === "Escape") {
                event.preventDefault();
                setOpen(false);
                button.focus();
                return;
            }
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                choose(optionsEls[current]);
                return;
            }
            if (event.key === "ArrowDown" || event.key === "ArrowUp") {
                event.preventDefault();
                const step = event.key === "ArrowDown" ? 1 : -1;
                let index = current < 0 ? 0 : current + step;
                index = Math.max(0, Math.min(optionsEls.length - 1, index));
                optionsEls[index].focus();
            }
        });
        /**
         * Chooses the policy option under the pointer.
         *
         * @param {MouseEvent} event Click in the list.
         * @returns {void} Nothing is returned.
         */
        list.addEventListener("click", function (event) {
            const option = event.target.closest(".member-sharing-option");
            event.preventDefault();
            event.stopPropagation();
            if (option) {
                choose(option);
            }
        });
        /**
         * Closes the policy list on a pointer outside it, and removes itself after the control leaves the document.
         *
         * @param {PointerEvent} event Document pointerdown.
         * @returns {void} Nothing is returned.
         */
        function onPointerDown(event) {
            if (!root.isConnected) {
                document.removeEventListener("pointerdown", onPointerDown, true);
                return;
            }
            if (root.contains(event.target) || list.contains(event.target)) {
                return;
            }
            if (!list.hidden) {
                setOpen(false);
            }
        }
        document.addEventListener("pointerdown", onPointerDown, true);

        root.appendChild(button);
        root.appendChild(list);
        paint();
        return {
            root: root,
            close: function () { setOpen(false); },
            refresh: paint
        };
    }

    return {
        createPolicyDropdown: createPolicyDropdown,
        policyChoices: policyChoices,
        paintInheritanceHint: paintInheritanceHint
    };
})();
