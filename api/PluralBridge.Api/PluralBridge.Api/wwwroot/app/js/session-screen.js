/**
 * Session screen. It paints the signed-in account, the selected anchor, and the account-scoped counts.
 * This file does not own the page frame, the output element, theme storage, Members navigation, or the workspace context.
 * Depends on createAppPage, clearOutput, updateSessionStatus, and output from legacy-app.js. Those run when render is called.
 * It reads window.PluralBridge.developerTools for the two switches and window.PluralBridge.navigator for the selected anchor and its icons.
 * The navigator keeps that anchor. Counts, the account, the API, and the database text come from the /api/me payload. This file does not request them.
 */
window.PluralBridge = window.PluralBridge || {};

/**
 * Builds the Session screen.
 * The caller passes the /api/me payload. This module does not fetch, store a theme, or release a context.
 * @returns {render: function(object): void} The Session screen API.
 */
window.PluralBridge.sessionScreen = (function () {
    /**
     * Reads one numeric count from the session payload.
     * @param {object} counts Count object. A missing object yields zero.
     * @param {string} key Count name.
     * @returns {number} The finite number, or zero.
     */
    function sessionCount(counts, key) {
        const value = counts && counts[key];
        const number = Number(value);
        return Number.isFinite(number) ? number : 0;
    }

    /**
     * Reads the developer workspace switch.
     * @returns {string} Enabled when workspaceTreeEnabled is strictly true. Otherwise Disabled.
     */
    function sessionWorkspaceLabel() {
        const tools = window.PluralBridge && window.PluralBridge.developerTools
            ? window.PluralBridge.developerTools
            : null;
        return tools && tools.workspaceTreeEnabled === true ? "Enabled" : "Disabled";
    }

    /**
     * Reads the developer database-write switch.
     * Writes are enabled only when databaseWritesDisabled is strictly false.
     * @returns {string} Enabled or Disabled. This is the switch, not permission to edit every object.
     */
    function sessionDatabaseWritesLabel() {
        const tools = window.PluralBridge && window.PluralBridge.developerTools
            ? window.PluralBridge.developerTools
            : null;
        return tools && tools.databaseWritesDisabled === false ? "Enabled" : "Disabled";
    }

    /**
     * Builds one labeled fact.
     * @param {string} labelText The label.
     * @param {string} valueText The value.
     * @returns {HTMLElement} The fact.
     */
    function createSessionFact(labelText, valueText) {
        const fact = document.createElement("p");
        fact.className = "session-fact";
        const label = document.createElement("span");
        label.className = "session-fact-label";
        label.textContent = labelText;
        const value = document.createElement("span");
        value.className = "session-fact-value";
        value.textContent = valueText;
        fact.appendChild(label);
        fact.appendChild(value);
        return fact;
    }

    /**
     * Builds one count card.
     * @param {string} labelText Card label.
     * @param {number} value Count.
     * @returns {HTMLElement} The card.
     */
    function createSessionCountCard(labelText, value, extraClass) {
        const card = document.createElement("article");
        card.className = extraClass ? "session-count-card " + extraClass : "session-count-card";
        const row = document.createElement("div");
        row.className = "session-count-row";
        const label = document.createElement("span");
        label.className = "session-count-label";
        label.textContent = labelText;
        const number = document.createElement("span");
        number.className = "session-count-value";
        number.textContent = String(value);
        row.appendChild(label);
        row.appendChild(number);
        card.appendChild(row);
        return card;
    }

    /**
     * Builds the expandable Anchors column from the three distinct anchor counts.
     * The total is Systems plus Groups plus Places. The breakdown starts open.
     * @param {number} systems System count.
     * @param {number} groups Group count.
     * @param {number} places Place count.
     * @returns {HTMLElement} The column. It starts expanded.
     */
    function createSessionAnchorCount(systems, groups, places) {
        const card = document.createElement("article");
        card.className = "session-count-card session-anchor-count";
        const total = systems + groups + places;
        const listId = "session-anchor-counts";
        const button = document.createElement("button");
        button.type = "button";
        button.className = "session-count-toggle";
        button.setAttribute("aria-expanded", "true");
        button.setAttribute("aria-controls", listId);
        card.classList.add("is-open");
        const navigatorView = window.PluralBridge && window.PluralBridge.navigator
            ? window.PluralBridge.navigator
            : null;
        const chevron = navigatorView && typeof navigatorView.createTreeChevron === "function"
            ? navigatorView.createTreeChevron(true)
            : document.createElement("span");
        const label = document.createElement("span");
        label.className = "session-count-label";
        label.id = listId + "-label";
        label.textContent = "Anchors";
        const number = document.createElement("span");
        number.className = "session-count-value";
        number.id = listId + "-value";
        number.textContent = String(total);
        button.setAttribute("aria-labelledby", label.id + " " + number.id);

        const list = document.createElement("div");
        list.id = listId;
        list.className = "session-anchor-lines";
        /**
         * Adds one anchor type row.
         * @param {string} objectType system, group, or place.
         * @param {string} labelText Visible name.
         * @param {number} value Distinct count.
         * @returns {void}
         */
        function addLine(objectType, labelText, value) {
            const line = document.createElement("div");
            line.className = "session-anchor-line";
            if (navigatorView && typeof navigatorView.createObjectIcon === "function") {
                const icon = navigatorView.createObjectIcon(objectType);
                if (icon) {
                    line.appendChild(icon);
                }
            }
            if (!line.firstChild) {
                const spacer = document.createElement("span");
                spacer.className = "session-anchor-icon";
                spacer.setAttribute("aria-hidden", "true");
                line.appendChild(spacer);
            }
            const text = document.createElement("span");
            text.textContent = labelText;
            const count = document.createElement("span");
            count.className = "session-count-value";
            count.textContent = String(value);
            line.appendChild(text);
            line.appendChild(count);
            list.appendChild(line);
        }
        addLine("system", "Systems", systems);
        addLine("group", "Groups", groups);
        addLine("place", "Places", places);

        /**
         * Shows or hides the Systems, Groups, and Places rows.
         * The button keeps the Anchors label and total either way.
         * @param {boolean} open True shows the breakdown.
         * @returns {void}
         */
        function setAnchorCountsOpen(open) {
            button.setAttribute("aria-expanded", open ? "true" : "false");
            card.classList.toggle("is-open", open);
            list.hidden = !open;
            chevron.classList.toggle("is-expanded", open);
        }

        /**
         * Toggles the breakdown from a pointer or keyboard click on the header.
         * @returns {void}
         */
        button.addEventListener("click", function () {
            setAnchorCountsOpen(button.getAttribute("aria-expanded") !== "true");
        });

        card.appendChild(chevron);
        card.appendChild(label);
        card.appendChild(number);
        card.appendChild(button);
        card.appendChild(list);
        return card;
    }

    /**
     * Groups a heading with the blocks under its divider.
     * @param {string} titleText Section title.
     * @param {HTMLElement[]} blocks Content under the heading.
     * @returns {HTMLElement} The section.
     */
    function createSessionSection(titleText, blocks) {
        const section = document.createElement("section");
        section.className = "session-section";
        const heading = document.createElement("h3");
        heading.className = "session-section-heading";
        heading.textContent = titleText;
        section.appendChild(heading);
        blocks.forEach(function (block) {
            section.appendChild(block);
        });
        return section;
    }

    /**
     * Places count cards in one compact column.
     * @param {HTMLElement[]} cards Cards in this column, from top to bottom.
     * @returns {HTMLElement} The column.
     */
    function createSessionCountGroup(cards) {
        const group = document.createElement("div");
        group.className = "session-count-group";
        cards.forEach(function (card) {
            group.appendChild(card);
        });
        return group;
    }

    /**
     * Paints the current workspace anchor, or an explicit empty selection.
     * @param {HTMLElement} panel Panel that receives the contents.
     * @returns {void}
     */
    function paintSessionAnchor(panel) {
        panel.replaceChildren();
        const navigatorView = window.PluralBridge && window.PluralBridge.navigator
            ? window.PluralBridge.navigator
            : null;
        const anchor = navigatorView && typeof navigatorView.getSelectedAnchor === "function"
            ? navigatorView.getSelectedAnchor()
            : null;
        if (!anchor) {
            const empty = document.createElement("p");
            empty.className = "session-anchor-empty";
            empty.textContent = "No anchor is selected.";
            panel.appendChild(empty);
            return;
        }

        const title = document.createElement("div");
        title.className = "session-anchor-title";
        if (navigatorView && typeof navigatorView.createObjectIcon === "function") {
            const icon = navigatorView.createObjectIcon(anchor.objectType);
            if (icon) {
                title.appendChild(icon);
            }
        }
        const typeName = anchor.objectType === "group"
            ? "Group"
            : anchor.objectType === "place"
                ? "Place"
                : "System";
        const name = document.createElement("span");
        name.textContent = typeName + ": " + (anchor.name || "(unnamed)");
        title.appendChild(name);
        const details = document.createElement("details");
        details.className = "developer-tools-panel session-anchor-details";
        const summary = document.createElement("summary");
        summary.className = "developer-tools-summary";
        summary.textContent = "Details";
        const id = document.createElement("p");
        id.className = "session-anchor-id";
        id.textContent = "ID: " + anchor.objectId;
        details.appendChild(summary);
        details.appendChild(id);
        panel.appendChild(title);
        panel.appendChild(details);
    }

    function render(payload) {
        clearOutput();

        const screen = createAppPage("Session");
        const wrapper = screen.page;
        wrapper.classList.add("session-screen");
        const pageTitle = wrapper.querySelector(".output-heading");
        if (pageTitle) {
            pageTitle.classList.add("session-page-title");
        }
        const body = screen.body;

        const facts = document.createElement("div");
        facts.className = "session-facts";
        const account = payload && payload.currentAccount ? payload.currentAccount : null;
        const accountName = account && (account.displayName || account.DisplayName)
            ? (account.displayName || account.DisplayName)
            : "";
        facts.appendChild(createSessionFact("Account:", accountName));
        const switches = document.createElement("div");
        switches.className = "session-switch-row";
        switches.appendChild(createSessionFact("Workspace:", sessionWorkspaceLabel()));
        const writes = createSessionFact("Database writes:", sessionDatabaseWritesLabel());
        writes.title = "This is the developer write switch. It does not grant permission to edit every object.";
        switches.appendChild(writes);
        facts.appendChild(switches);
        body.appendChild(facts);

        const anchorPanel = document.createElement("div");
        anchorPanel.className = "session-anchor-panel";
        paintSessionAnchor(anchorPanel);
        body.appendChild(createSessionSection("Current anchor", [anchorPanel]));

        const counts = payload && payload.counts ? payload.counts : null;
        const scope = document.createElement("p");
        scope.className = "session-scope";
        scope.textContent = "Distinct records for this signed-in account. Repeated tree rows are not counted again.";
        const recordGrid = document.createElement("div");
        recordGrid.className = "session-count-grid session-record-grid";
        recordGrid.appendChild(createSessionAnchorCount(
            sessionCount(counts, "systems"),
            sessionCount(counts, "groups"),
            sessionCount(counts, "places")
        ));
        recordGrid.appendChild(createSessionCountGroup([
            createSessionCountCard("Members", sessionCount(counts, "members"), "session-members-count"),
            createSessionCountCard("Custom Fields", sessionCount(counts, "customFields"), "session-custom-count")
        ]));
        recordGrid.appendChild(createSessionCountGroup([
            createSessionCountCard("Fronting history", sessionCount(counts, "frontHistory"), "session-fronting-count")
        ]));
        body.appendChild(createSessionSection("Record Counts", [scope, recordGrid]));

        const importGrid = document.createElement("div");
        importGrid.className = "session-count-grid session-import-grid";
        importGrid.appendChild(createSessionCountGroup([
            createSessionCountCard("Source systems", sessionCount(counts, "sourceSystems"), "session-source-systems"),
            createSessionCountCard("Source ID mappings", sessionCount(counts, "sourceIdMappings"), "session-source-mappings")
        ]));
        importGrid.appendChild(createSessionCountGroup([
            createSessionCountCard("Import batches", sessionCount(counts, "importBatches"), "session-import-batches")
        ]));
        importGrid.appendChild(createSessionCountGroup([
            createSessionCountCard("Source records", sessionCount(counts, "sourceRecords"), "session-source-records")
        ]));
        body.appendChild(createSessionSection("Import records", [importGrid]));

        const identity = document.createElement("div");
        identity.className = "session-facts session-settings";
        identity.appendChild(createSessionFact("API:", payload && payload.api ? payload.api : ""));
        identity.appendChild(createSessionFact("Database:", payload && payload.database ? payload.database : ""));

        const jsonBlock = document.createElement("pre");
        jsonBlock.className = "member-json json-output";
        jsonBlock.textContent = JSON.stringify(payload, null, 2);

        const jsonDetails = document.createElement("details");
        jsonDetails.className = "me-json-details";

        const jsonSummary = document.createElement("summary");
        jsonSummary.textContent = "Raw JSON";

        jsonDetails.appendChild(jsonSummary);
        jsonDetails.appendChild(jsonBlock);
        body.appendChild(createSessionSection("Settings", [identity, jsonDetails]));

        output.appendChild(wrapper);
        updateSessionStatus();
    }

    return {
        render: render
    };
})();
