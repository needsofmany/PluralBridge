/** User Settings demonstration: sample preferences, session information and import diagnostics. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.userSettingsDemo = (function () {
    function open() {
        const shared = window.PluralBridge.settingsDemoDialog;
        const { createElement, makeRows, makeGroup, makeDisclosure, makeJson } = shared;
        let timezone = "America/Los_Angeles";
        const demoAccountId = "0f6746c3-6e96-e93f-336f-687708b624ed";
        const demoSessionId = "13d2a720-58f1-461e-8391-b78957a56e2c";
        const demoSystemId = "81e4e4a3-0a78-51ff-add4-aab5862f27fa";
        const demoMetadata = {
            systemId: demoSystemId,
            importMetadata: {
                systemExists: true, sourceSystemCount: 1, importBatchCount: 1,
                sourceRecordCount: 945, sourceIdMappingCount: 945,
                latestImportBatch: {
                    source: "PluralBridge-Prequel", sourceSystemCode: "APPARYLLIS",
                    status: "completed", completedAt: "5/8/2026, 9:01:56 PM"
                }
            }
        };
        const sampleEntities = [
            { type: "system", sourceId: "system-001", id: demoSystemId },
            { type: "member", sourceId: "member-001", id: "b2d8c2d0-ffb4-4f76-8e7a-54f550cf9001" },
            { type: "member", sourceId: "member-002", id: "b2d8c2d0-ffb4-4f76-8e7a-54f550cf9002" }
        ];
        const pages = [
            { title: "Settings", description: "example9@example.test · Member since May 11, 2026", settings: true, groups: [] },
            { title: "Account", description: "Current account and authentication information.", groups: [
                ["Account information", [["Account name", "Example 9"], ["Account ID", demoAccountId], ["Account status", "Active"]]],
                ["Current session", [["Session ID", demoSessionId], ["Signed in at", "Dec 24, 2026 · 2:27 PM"], ["Authentication status", "Authenticated"]]]
            ] },
            { title: "Workspace", description: "The current account’s workspace.", groups: [
                ["Workspace information", [["Account", "Example 9"], ["Workspace status", "Loaded"]]],
                ["Current anchor", [["Name", "B"], ["Type", "System"], ["Object ID", demoSystemId]]],
                ["Database writes", [["Database connection", "Available"], ["Write permissions", "Enabled"]]]
            ] },
            { title: "Record counts", description: "Record counts for the current account.", groups: [
                ["Plural map", [["Systems", "3"], ["Groups", "1"], ["Places", "1"], ["Members", "5"]]],
                ["Additional records", [["Fronting history", "6"], ["Notes", "2"], ["Relationships", "3"]]]
            ] },
            { title: "Import", description: "Data imported into the current account.", importDetails: true, groups: [
                ["Import information", [["Import source", "PluralBridge-Prequel"], ["Import status", "Completed"]]]
            ] },
            { title: "Developer", description: "Structured diagnostic information.", developer: true, groups: [] }
        ];

        function makeSampleList(mapping) {
            const list = createElement("div", "settings-demo-sample-list");
            list.append(createElement("p", "settings-demo-disclosure-subtitle", "3 sample records shown"));
            sampleEntities.forEach(function (entity, i) {
                const record = mapping ? {
                    sourceIdMapId: "d7f0c1a0-646b-4e43-9b8b-00000000000" + String(i + 1),
                    sourceEntityTypeCode: entity.type, sourceId: entity.sourceId, sourceSystemCode: "APPARYLLIS",
                    pluralBridgeEntityTypeCode: entity.type, pluralBridgeId: entity.id
                } : {
                    sourceRecordId: "72d2d3a0-66d8-442f-84e4-00000000000" + String(i + 1),
                    sourceEntityTypeCode: entity.type, sourceId: entity.sourceId, sourceSystemCode: "APPARYLLIS"
                };
                list.append(makeDisclosure(entity.type + " · " + entity.sourceId,
                    mapping ? entity.type + " → " + entity.id : record.sourceRecordId, makeJson(record), false));
            });
            return list;
        }

        function makeImportDetails(article) {
            const data = createElement("div", "settings-demo-import-data");
            data.append(makeRows([["Source systems", "1 record"], ["Privacy buckets", "2 sample records"]]));
            data.append(makeDisclosure("Source records", "", makeSampleList(false), false, "945 records"));
            data.append(makeDisclosure("Source ID mappings", "", makeSampleList(true), false, "945 records"));
            article.append(makeGroup("Imported data", data));

            const metadata = demoMetadata.importMetadata;
            const body = createElement("div", "settings-demo-metadata");
            body.append(makeRows([["System ID", demoMetadata.systemId], ["System exists", "yes"]]));
            body.append(createElement("h5", "settings-demo-group-title", "Import ledger counts"));
            const counts = createElement("div", "settings-demo-ledger-grid");
            [
                ["source systems", metadata.sourceSystemCount],
                ["import batches", metadata.importBatchCount],
                ["source records", metadata.sourceRecordCount],
                ["source ID mappings", metadata.sourceIdMappingCount]
            ].forEach(function (pair) {
                const tile = createElement("div", "settings-demo-ledger-count");
                tile.append(createElement("strong", "", String(pair[1])), createElement("span", "", pair[0]));
                counts.append(tile);
            });
            body.append(counts);
            body.append(createElement("h5", "settings-demo-group-title", "Latest import batch"));
            const batch = metadata.latestImportBatch;
            body.append(makeDisclosure(batch.source, batch.sourceSystemCode + " · " + batch.status + " " + batch.completedAt,
                makeRows([["Source", batch.source], ["Source system", batch.sourceSystemCode], ["Status", batch.status], ["Completed at", batch.completedAt]]), false));
            body.append(makeDisclosure("Raw JSON", "", makeJson(demoMetadata), false));
            const section = createElement("section", "settings-demo-group");
            section.append(createElement("h4", "settings-demo-group-title", "Import metadata"),
                createElement("p", "settings-demo-metadata-description", "Import health and lineage summary for this system."),
                makeDisclosure("Import status", "system exists", body, true));
            article.append(section);
        }

        function makeSettings(article, context) {
            const preferences = makeRows([
                ["Display name", ""], ["Email", "example9@example.test"], ["Language", ""],
                ["Appearance", ""], ["Timezone", ""]
            ]);

            // Sample-only controls; the real account is never read or modified.
            const displayRow = preferences.children[0];
            const displayButton = createElement("button", "settings-demo-neutral-button", "Set display name");
            displayButton.type = "button";
            displayButton.disabled = true;
            displayButton.title = "Demo only";
            displayRow.lastElementChild.append(displayButton);

            const emailRow = preferences.children[1];
            const emailLabel = emailRow.firstElementChild;
            emailLabel.append(createElement("span", "settings-demo-verified", "Verified"));
            emailRow.lastElementChild.classList.add("settings-demo-email-value");

            function addSelect(row, id, labelText, choices, value, onChange) {
                const label = createElement("label", "", labelText);
                label.htmlFor = id;
                row.firstElementChild.replaceChildren(label);
                const select = createElement("select", "settings-demo-appearance");
                select.id = id;
                choices.forEach(function (pair) {
                    const option = createElement("option", "", pair[1]);
                    option.value = pair[0];
                    select.append(option);
                });
                select.value = value;
                if (onChange) select.addEventListener("change", function () {
                    if (choices.some(function (pair) { return pair[0] === select.value; })) onChange(select.value);
                });
                row.lastElementChild.append(select);
            }

            addSelect(preferences.children[2], "settings-demo-language", "Language",
                [["en", "English"]], "en");
            addSelect(preferences.children[3], "settings-demo-appearance", "Appearance",
                [["light", "Light"], ["dark", "Dark"], ["system", "System"]], context.getAppearance(),
                function (value) { context.setAppearance(value); });
            addSelect(preferences.children[4], "settings-demo-timezone", "Timezone",
                [["America/Los_Angeles", "Pacific Time"], ["America/Denver", "Mountain Time"],
                    ["America/Chicago", "Central Time"], ["America/New_York", "Eastern Time"], ["UTC", "UTC"]],
                timezone, function (value) { timezone = value; });
            article.append(makeGroup("Preferences", preferences));
            article.append(makeGroup("Application", makeRows([["Archived members", "Hidden"]])));

            const danger = createElement("section", "settings-demo-group settings-demo-danger-zone");
            const dangerHeading = createElement("h4", "settings-demo-danger-heading", "DANGER ZONE");
            const deleteBox = createElement("div", "settings-demo-delete-box");
            const identity = createElement("div", "settings-demo-delete-information");
            identity.append(createElement("div", "settings-demo-delete-title", "Delete your profile"),
                createElement("p", "settings-demo-delete-description", "Permanently delete the user example9@example.test."));
            const deleteUser = createElement("button", "settings-demo-delete-user", "Delete user");
            deleteUser.type = "button";
            deleteUser.disabled = true;
            deleteUser.title = "Demo only. No user can be deleted.";
            deleteBox.append(identity, deleteUser);
            danger.append(dangerHeading, deleteBox);
            article.append(danger);
        }

        function makeDeveloper(article) {
            article.append(makeDisclosure("Raw JSON", "",
                makeJson({
                    account: "Example 9", accountId: demoAccountId, sessionId: demoSessionId, authenticated: true,
                    currentAnchor: { type: "system", name: "B", objectId: demoSystemId }
                }), false));
        }

        function renderPage(page, context) {
            const heading = createElement("h3", "settings-demo-page-title", page.settings ? "General" : page.title);
            const description = createElement("p", "settings-demo-description", page.description);
            const article = createElement("div", "settings-demo-page");
            article.append(heading, description);
            page.groups.forEach(function (group) {
                article.append(makeGroup(group[0], makeRows(group[1])));
            });
            if (page.importDetails) makeImportDetails(article);
            if (page.settings) makeSettings(article, context);
            if (page.developer) makeDeveloper(article);
            return article;
        }

        return shared.open({
            kind: "user", title: "User Settings", closeLabel: "Close settings demo",
            navigationLabel: "Session categories", pages, renderPage
        });
    }
    return { open };
})();
