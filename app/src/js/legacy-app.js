const apiBaseUrl = "";

/**
 * Writes one legacy URL when log-urls is enabled.
 * The path assigned or requested is unchanged.
 * @param {string} operation Function or step that built the URL.
 * @param {string} constructed Path or URL before browser resolution.
 * @param {string} [method] HTTP method for a request. Omitted for an image or navigation assignment.
 * @returns {void}
 */
function logUrl(operation, constructed, method) {
  const diagnostics = window.PluralBridge && window.PluralBridge.diagnostics;
  if (diagnostics && typeof diagnostics.logUrl === "function") {
    diagnostics.logUrl(operation, constructed, method);
  }
}

let selectedSystemId = null;
const membersUiStorageKeyPrefix = "pb.membersUiState.";
let membersUiStorageKey = null;
let membersUiStorageLoaded = false;
let membersUiStorageLoading = false;
let membersTreeDismissController = null;

const output = document.getElementById("appOutput");
let contractRenderGeneration = 0;
const contractButtons = document.querySelectorAll("[data-contract]");
const sessionButtons = document.querySelectorAll("[data-session-action]");
const loginForm = document.getElementById("loginForm");
const sessionStatus = document.getElementById("sessionStatus");

const endpointBuilders = {
  me: async function() {
    return "/api/me/session";
  },
  sourceSystems: async function() {
    return "/api/source-systems";
  },
  importBatches: async function() {
    return "/api/import-batches";
  },
  systems: async function() {
    return "/api/systems";
  },
  members: async function() {
    return "/api/systems/" + (await getProofSystemId()) + "/members";
  },
  privacyBuckets: async function() {
    return "/api/systems/" + (await getProofSystemId()) + "/privacy-buckets";
  },
  customFields: async function() {
    return "/api/systems/" + (await getProofSystemId()) + "/custom-fields";
  },
  frontHistory: async function() {
    return "/api/systems/" + (await getProofSystemId()) + "/front-history";
  },
  sourceRecords: async function() {
    return "/api/systems/" + (await getProofSystemId()) + "/source-records";
  },
  sourceIdMappings: async function() {
    return "/api/systems/" + (await getProofSystemId()) + "/source-id-mappings";
  },
  importMetadata: async function() {
    return "/api/systems/" + (await getProofSystemId()) + "/import-metadata";
  }
};

function updateSessionStatus() {
    if (sessionStatus) {
        sessionStatus.textContent = "You are signed in to PluralBridge.";
    }
}

function clearOutput() {
    window.PluralBridge.navigatorDemo?.unmount();
    const membersApi = window.PluralBridge && window.PluralBridge.members
        ? window.PluralBridge.members
        : null;
    if (membersApi && typeof membersApi.releaseAddMenuHandlers === "function") {
        membersApi.releaseAddMenuHandlers();
    }
    if (membersApi && typeof membersApi.closeAddMemberDialog === "function") {
        membersApi.closeAddMemberDialog();
    }

    output.replaceChildren();
}

function renderPayload(payload) {
    clearOutput();

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "json-output";
    jsonBlock.textContent = JSON.stringify(payload, null, 2);

    output.appendChild(jsonBlock);
    updateSessionStatus();
}

function renderSelectionNote(labelText) {
    clearOutput();

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = (labelText || "Item") + " selected.";

    wrapper.appendChild(note);
    output.appendChild(wrapper);
    updateSessionStatus();
}

function readMembersUiStateFromStorage(storageKey) {
    if (!storageKey || typeof window.localStorage === "undefined") {
        return null;
    }

    try {
        const raw = window.localStorage.getItem(storageKey);
        return raw ? JSON.parse(raw) : null;
    } catch (error) {
        return null;
    }
}

function writeMembersUiStateToStorage(state) {
    if (!membersUiStorageKey || typeof window.localStorage === "undefined") {
        return;
    }

    const snapshot = {
        version: 3,
        systemPanelPinned: Boolean(state.systemPanelPinned),
        systemPanelOpen: Boolean(state.systemPanelOpen),
        preferredSelectionKind: state.preferredSelectionKind || "system",
        preferredSystemId: state.preferredSystemId || null,
        preferredGroupKey: state.preferredGroupKey || null,
        expandedSystemTreeNodes: state.expandedSystemTreeNodes || {}
    };

    try {
        window.localStorage.setItem(
            membersUiStorageKey,
            JSON.stringify(snapshot)
        );
    } catch (error) {
        // Ignore storage write failures in restricted environments.
    }
}

function applyPersistedMembersUiState(state, persistedState) {
    if (!persistedState || typeof persistedState !== "object") {
        return;
    }

    /* Pin and open stay at the startup default. A stored closed or unpinned flag does not replace it. */

    if (typeof persistedState.preferredSystemId === "string") {
        state.preferredSystemId = persistedState.preferredSystemId;
    }

    if (
        persistedState.preferredSelectionKind === "group" ||
        persistedState.preferredSelectionKind === "system"
    ) {
        state.preferredSelectionKind = persistedState.preferredSelectionKind;
    }

    if (typeof persistedState.preferredGroupKey === "string") {
        state.preferredGroupKey = persistedState.preferredGroupKey;
    }

    if (
        persistedState.expandedSystemTreeNodes &&
        typeof persistedState.expandedSystemTreeNodes === "object"
    ) {
        state.expandedSystemTreeNodes = Object.assign(
            {
                "systems-root": true
            },
            persistedState.expandedSystemTreeNodes
        );
    }
}

function ensureMembersUiStateLoaded(state, rerender) {
    if (membersUiStorageLoaded || membersUiStorageLoading) {
        return;
    }

    const apiClient =
        window.PluralBridge && window.PluralBridge.apiClient
            ? window.PluralBridge.apiClient
            : null;

    if (!apiClient || typeof apiClient.fetchJson !== "function") {
        membersUiStorageLoaded = true;
        return;
    }

    membersUiStorageLoading = true;

    apiClient.fetchJson("/api/me")
        .then(function (payload) {
            const accountId =
                payload &&
                payload.currentAccount &&
                payload.currentAccount.accountId
                    ? String(payload.currentAccount.accountId)
                    : "anonymous";

            membersUiStorageKey =
                membersUiStorageKeyPrefix + accountId.toLowerCase();

            const persistedState =
                readMembersUiStateFromStorage(membersUiStorageKey);

            applyPersistedMembersUiState(state, persistedState);
        })
        .catch(function () {
            membersUiStorageKey = membersUiStorageKeyPrefix + "anonymous";
        })
        .finally(function () {
            membersUiStorageLoading = false;
            membersUiStorageLoaded = true;

            if (typeof rerender === "function") {
                rerender();
            }
        });
}

function getSourceSystemsFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.sourceSystems)) {
        return payload.sourceSystems;
    }

    return [];
}

function getSourceSystemDisplayName(sourceSystem) {
    if (sourceSystem && sourceSystem.displayName) {
        return sourceSystem.displayName;
    }

    if (sourceSystem && sourceSystem.sourceSystemCode) {
        return sourceSystem.sourceSystemCode;
    }

    return "(unnamed source system)";
}

function getSourceSystemCode(sourceSystem) {
    return sourceSystem && sourceSystem.sourceSystemCode ? sourceSystem.sourceSystemCode : "";
}

function createSourceSystemAccordion(sourceSystem) {
    const details = document.createElement("details");
    details.className = "member-card";

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = getSourceSystemDisplayName(sourceSystem);

    const code = document.createElement("span");
    code.className = "member-pronouns";
    code.textContent = getSourceSystemCode(sourceSystem);

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(code);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const content = document.createElement("div");
    content.className = "member-content";

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(sourceSystem, null, 2);

    content.appendChild(jsonBlock);
    body.appendChild(content);
    details.appendChild(body);

    return details;
}

function renderSourceSystems(payload) {
    clearOutput();

    const sourceSystems = getSourceSystemsFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Source systems";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = sourceSystems.length + " source systems returned from the read-only API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (sourceSystems.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No source systems were returned.";
        wrapper.appendChild(empty);
    } else {
        sourceSystems.forEach(function (sourceSystem) {
            wrapper.appendChild(createSourceSystemAccordion(sourceSystem));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}


function getSystemsFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.systems)) {
        return payload.systems;
    }

    return [];
}

function getSystemDisplayName(system) {
    if (system && system.systemName) {
        return system.systemName;
    }

    return "(unnamed system)";
}

function getSystemSubtitle(system) {
    if (system && system.description) {
        return system.description;
    }

    if (system && system.systemId) {
        return system.systemId;
    }

    return "";
}

function createSystemAccordion(system) {
    const details = document.createElement("details");
    details.className = "member-card";

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = getSystemDisplayName(system);

    const subtitle = document.createElement("span");
    subtitle.className = "member-pronouns";
    subtitle.textContent = getSystemSubtitle(system);

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(subtitle);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const content = document.createElement("div");
    content.className = "member-content";

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(system, null, 2);

    content.appendChild(jsonBlock);
    body.appendChild(content);
    details.appendChild(body);

    return details;
}

function renderSystems(payload) {
    clearOutput();

    const systems = getSystemsFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Systems";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = systems.length + " systems returned from the read-only API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (systems.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No systems were returned.";
        wrapper.appendChild(empty);
    } else {
        systems.forEach(function (system) {
            wrapper.appendChild(createSystemAccordion(system));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}

function createMeField(labelText, valueText) {
    const item = document.createElement("div");
    item.className = "me-field";

    const label = document.createElement("span");
    label.className = "me-label";
    label.textContent = labelText;

    const value = document.createElement("span");
    value.className = "me-value";
    value.textContent = valueText || "(none)";

    item.appendChild(label);
    item.appendChild(value);

    return item;
}

function createMeCount(labelText, valueText) {
    const item = document.createElement("div");
    item.className = "me-count";

    const value = document.createElement("span");
    value.className = "me-count-value";
    value.textContent = String(valueText);

    const label = document.createElement("span");
    label.className = "me-count-label";
    label.textContent = labelText;

    item.appendChild(value);
    item.appendChild(label);

    return item;
}

/**
 * Builds the shared full-page frame. Session and later full-page screens use it.
 * The title and toolbar stay visible. The body is the only scroller.
 * The leading toolbar group is empty so the row matches the Members toolbar when a screen has few actions.
 * @param {string} titleText Page title.
 * @returns {{page: HTMLElement, body: HTMLElement}} The frame and its scrolling body.
 */
function createAppPage(titleText) {
    const page = document.createElement("section");
    page.className = "app-page member-list";

    const header = document.createElement("div");
    header.className = "member-screen-header app-page-header";
    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = titleText;
    header.appendChild(heading);

    const toolbar = document.createElement("div");
    toolbar.className = "member-toolbar app-page-toolbar";
    toolbar.setAttribute("aria-label", titleText + " toolbar");
    const leading = document.createElement("div");
    leading.className = "member-toolbar-group";
    const trailing = document.createElement("div");
    trailing.className = "member-toolbar-group member-toolbar-view-group";
    if (window.PluralBridge.members && typeof window.PluralBridge.members.createThemeToolbarButton === "function") {
        trailing.appendChild(window.PluralBridge.members.createThemeToolbarButton());
    }
    toolbar.appendChild(leading);
    toolbar.appendChild(trailing);

    const body = document.createElement("div");
    body.className = "app-page-body";
    page.appendChild(header);
    page.appendChild(toolbar);
    page.appendChild(body);
    return {
        page: page,
        body: body
    };
}

/**
 * Shows the Session screen from the current account payload.
 * The screen module paints the page. This function stays so the contract route can call it.
 * @param {object} payload The /api/me/session payload.
 * @returns {void}
 */
function renderMe(payload) {
    window.PluralBridge.sessionScreen.render(payload);
}


function getPrivacyBucketsFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.privacyBuckets)) {
        return payload.privacyBuckets;
    }

    return [];
}

function getPrivacyBucketName(bucket) {
    return bucket && bucket.bucketName ? bucket.bucketName : "(unnamed privacy bucket)";
}

function getPrivacyBucketSubtitle(bucket) {
    if (bucket && bucket.description) {
        return bucket.description;
    }

    if (bucket && bucket.privacyBucketId) {
        return bucket.privacyBucketId;
    }

    return "";
}

function createPrivacyBucketAccordion(bucket) {
    const details = document.createElement("details");
    details.className = "member-card";

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = getPrivacyBucketName(bucket);

    const subtitle = document.createElement("span");
    subtitle.className = "member-pronouns";
    subtitle.textContent = getPrivacyBucketSubtitle(bucket);

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(subtitle);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const content = document.createElement("div");
    content.className = "member-content";

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(bucket, null, 2);

    content.appendChild(jsonBlock);
    body.appendChild(content);
    details.appendChild(body);

    return details;
}

function renderPrivacyBuckets(payload) {
    clearOutput();

    const privacyBuckets = getPrivacyBucketsFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Privacy buckets";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = privacyBuckets.length + " privacy buckets returned from the read-only API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (privacyBuckets.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No privacy buckets were returned.";
        wrapper.appendChild(empty);
    } else {
        privacyBuckets.forEach(function (bucket) {
            wrapper.appendChild(createPrivacyBucketAccordion(bucket));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}

function getCustomFieldsFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.customFields)) {
        return payload.customFields;
    }

    return [];
}

function getCustomFieldName(customField) {
    return customField && customField.fieldName ? customField.fieldName : "(unnamed custom field)";
}

function getCustomFieldSubtitle(customField) {
    if (customField && customField.description) {
        return customField.description;
    }

    if (customField && customField.fieldTypeCode !== null && customField.fieldTypeCode !== undefined) {
        return "Field type code " + customField.fieldTypeCode;
    }

    if (customField && customField.customFieldId) {
        return customField.customFieldId;
    }

    return "";
}

function createCustomFieldAccordion(customField) {
    const details = document.createElement("details");
    details.className = "member-card";

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = getCustomFieldName(customField);

    const subtitle = document.createElement("span");
    subtitle.className = "member-pronouns";
    subtitle.textContent = getCustomFieldSubtitle(customField);

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(subtitle);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const content = document.createElement("div");
    content.className = "member-content";

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(customField, null, 2);

    content.appendChild(jsonBlock);
    body.appendChild(content);
    details.appendChild(body);

    return details;
}

function renderCustomFields(payload) {
    clearOutput();

    const customFields = getCustomFieldsFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Custom fields";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = customFields.length + " custom fields returned from the read-only API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (customFields.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No custom fields were returned.";
        wrapper.appendChild(empty);
    } else {
        customFields.forEach(function (customField) {
            wrapper.appendChild(createCustomFieldAccordion(customField));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}

function getImportBatchesFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.importBatches)) {
        return payload.importBatches;
    }

    return [];
}

function getImportBatchName(importBatch) {
    if (importBatch && importBatch.sourceExportName) {
        return importBatch.sourceExportName;
    }

    if (importBatch && importBatch.importToolName) {
        return importBatch.importToolName;
    }

    if (importBatch && importBatch.importBatchId) {
        return importBatch.importBatchId;
    }

    return "(unnamed import batch)";
}

function formatImportBatchTime(value) {
    if (!value) {
        return "";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return value;
    }

    return window.PluralBridge.accountTimeZone.format(date);
}

function getImportBatchSubtitle(importBatch) {
    if (!importBatch) {
        return "";
    }

    const parts = [];

    if (importBatch.sourceSystemCode) {
        parts.push(importBatch.sourceSystemCode);
    }

    if (importBatch.importCompletedAtUtc) {
        parts.push("completed " + formatImportBatchTime(importBatch.importCompletedAtUtc));
    } else if (importBatch.importStartedAtUtc) {
        parts.push("started " + formatImportBatchTime(importBatch.importStartedAtUtc));
    }

    return parts.join(" · ");
}

function createImportBatchAccordion(importBatch) {
    const details = document.createElement("details");
    details.className = "member-card";

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = getImportBatchName(importBatch);

    const subtitle = document.createElement("span");
    subtitle.className = "member-pronouns";
    window.PluralBridge.accountTimeZone.bind(subtitle, function () {
        return getImportBatchSubtitle(importBatch);
    });

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(subtitle);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const content = document.createElement("div");
    content.className = "member-content";

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(importBatch, null, 2);

    content.appendChild(jsonBlock);
    body.appendChild(content);
    details.appendChild(body);

    return details;
}

function renderImportBatches(payload) {
    clearOutput();

    const importBatches = getImportBatchesFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Import batches";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = importBatches.length + " import batches returned from the read-only API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (importBatches.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No import batches were returned.";
        wrapper.appendChild(empty);
    } else {
        importBatches.forEach(function (importBatch) {
            wrapper.appendChild(createImportBatchAccordion(importBatch));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}

function getSourceRecordsFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.sourceRecords)) {
        return payload.sourceRecords;
    }

    return [];
}

function getSourceRecordName(sourceRecord) {
    if (!sourceRecord) {
        return "(unknown source record)";
    }

    if (sourceRecord.sourceEntityTypeCode && sourceRecord.sourceId) {
        return sourceRecord.sourceEntityTypeCode + " · " + sourceRecord.sourceId;
    }

    if (sourceRecord.sourceEntityTypeCode) {
        return sourceRecord.sourceEntityTypeCode;
    }

    if (sourceRecord.sourceRecordId) {
        return sourceRecord.sourceRecordId;
    }

    return "(unknown source record)";
}

function getSourceRecordSubtitle(sourceRecord) {
    if (!sourceRecord) {
        return "";
    }

    const parts = [];

    if (sourceRecord.sourceSystemCode) {
        parts.push(sourceRecord.sourceSystemCode);
    }

    if (sourceRecord.sourceEndpoint) {
        parts.push(sourceRecord.sourceEndpoint);
    }

    return parts.join(" · ");
}

function createSourceRecordAccordion(sourceRecord) {
    const details = document.createElement("details");
    details.className = "member-card";

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = getSourceRecordName(sourceRecord);

    const subtitle = document.createElement("span");
    subtitle.className = "member-pronouns";
    subtitle.textContent = getSourceRecordSubtitle(sourceRecord);

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(subtitle);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const content = document.createElement("div");
    content.className = "member-content";

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(sourceRecord, null, 2);

    content.appendChild(jsonBlock);
    body.appendChild(content);
    details.appendChild(body);

    return details;
}

function renderSourceRecords(payload) {
    clearOutput();

    const sourceRecords = getSourceRecordsFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Source records";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = sourceRecords.length + " source records returned from the read-only API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (sourceRecords.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No source records were returned.";
        wrapper.appendChild(empty);
    } else {
        sourceRecords.forEach(function (sourceRecord) {
            wrapper.appendChild(createSourceRecordAccordion(sourceRecord));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}

function getSourceIdMappingsFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.sourceIdMappings)) {
        return payload.sourceIdMappings;
    }

    return [];
}

function getSourceIdMappingName(mapping) {
    if (!mapping) {
        return "(unknown source ID mapping)";
    }

    if (mapping.sourceEntityTypeCode && mapping.sourceId) {
        return mapping.sourceEntityTypeCode + " · " + mapping.sourceId;
    }

    if (mapping.sourceEntityTypeCode) {
        return mapping.sourceEntityTypeCode;
    }

    if (mapping.sourceIdMapId) {
        return mapping.sourceIdMapId;
    }

    return "(unknown source ID mapping)";
}

function getSourceIdMappingSubtitle(mapping) {
    if (!mapping) {
        return "";
    }

    const parts = [];

    if (mapping.sourceSystemCode) {
        parts.push(mapping.sourceSystemCode);
    }

    if (mapping.pluralBridgeEntityTypeCode && mapping.pluralBridgeId) {
        parts.push(mapping.pluralBridgeEntityTypeCode + " → " + mapping.pluralBridgeId);
    } else if (mapping.pluralBridgeEntityTypeCode) {
        parts.push(mapping.pluralBridgeEntityTypeCode);
    } else if (mapping.pluralBridgeId) {
        parts.push(mapping.pluralBridgeId);
    }

    return parts.join(" · ");
}

function createSourceIdMappingAccordion(mapping) {
    const details = document.createElement("details");
    details.className = "member-card";

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = getSourceIdMappingName(mapping);

    const subtitle = document.createElement("span");
    subtitle.className = "member-pronouns";
    subtitle.textContent = getSourceIdMappingSubtitle(mapping);

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(subtitle);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const content = document.createElement("div");
    content.className = "member-content";

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(mapping, null, 2);

    content.appendChild(jsonBlock);
    body.appendChild(content);
    details.appendChild(body);

    return details;
}

function renderSourceIdMappings(payload) {
    clearOutput();

    const sourceIdMappings = getSourceIdMappingsFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Source ID mappings";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = sourceIdMappings.length + " source ID mappings returned from the read-only  API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (sourceIdMappings.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No source ID mappings were returned.";
        wrapper.appendChild(empty);
    } else {
        sourceIdMappings.forEach(function (mapping) {
            wrapper.appendChild(createSourceIdMappingAccordion(mapping));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}

function renderImportMetadata(payload) {
    clearOutput();

    const metadata = payload && payload.importMetadata ? payload.importMetadata : {};

    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Import metadata";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = "Import health and lineage summary for this system.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    const details = document.createElement("details");
    details.className = "member-card";
    details.open = true;

    const summary = document.createElement("summary");
    summary.className = "member-summary";

    const identity = document.createElement("span");
    identity.className = "member-identity";

    const name = document.createElement("span");
    name.className = "member-name";
    name.textContent = "Import status";

    const subtitle = document.createElement("span");
    subtitle.className = "member-pronouns";
    subtitle.textContent = metadata.systemExists === true ? "system exists" : "system missing";

    const chevron = document.createElement("span");
    chevron.className = "member-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    identity.appendChild(name);
    identity.appendChild(subtitle);

    summary.appendChild(identity);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const body = document.createElement("div");
    body.className = "member-body";

    const fields = document.createElement("div");
    fields.className = "me-fields";

    fields.appendChild(createMeField("System ID", payload && payload.systemId ? payload.systemId : ""));
    fields.appendChild(createMeField("System exists", metadata.systemExists === true ? "yes" : "no"));

    body.appendChild(fields);

    const countsHeading = document.createElement("h3");
    countsHeading.className = "me-section-heading";
    countsHeading.textContent = "Import ledger counts";
    body.appendChild(countsHeading);

    const countsGrid = document.createElement("div");
    countsGrid.className = "me-count-grid";

    countsGrid.appendChild(createMeCount("source systems", metadata.sourceSystemCount));
    countsGrid.appendChild(createMeCount("import batches", metadata.importBatchCount));
    countsGrid.appendChild(createMeCount("source records", metadata.sourceRecordCount));
    countsGrid.appendChild(createMeCount("source ID mappings", metadata.sourceIdMappingCount));

    body.appendChild(countsGrid);

    if (metadata.latestImportBatch) {
        const batchHeading = document.createElement("h3");
        batchHeading.className = "me-section-heading";
        batchHeading.textContent = "Latest import batch";
        body.appendChild(batchHeading);

        body.appendChild(createImportBatchAccordion(metadata.latestImportBatch));
    }

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "member-json json-output";
    jsonBlock.textContent = JSON.stringify(payload, null, 2);

    const jsonDetails = document.createElement("details");
    jsonDetails.className = "me-json-details";

    const jsonSummary = document.createElement("summary");
    jsonSummary.textContent = "Raw JSON";

    jsonDetails.appendChild(jsonSummary);
    jsonDetails.appendChild(jsonBlock);
    body.appendChild(jsonDetails);

    details.appendChild(body);
    wrapper.appendChild(details);

    output.appendChild(wrapper);
    updateSessionStatus();
}

function getMembersFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.members)) {
        return payload.members;
    }

    return [];
}

function getMemberDisplayName(member) {
    return member && member.displayName ? member.displayName : "(unnamed member)";
}

function getMemberPronouns(member) {
    return member && member.pronouns ? member.pronouns : "";
}

function getMemberDescription(member) {
    return member && member.description ? member.description : "No description available.";
}

function getMembersUiState() {
    window.PluralBridge = window.PluralBridge || {};

    if (!window.PluralBridge.membersUiState) {
        window.PluralBridge.membersUiState = {
            systemPanelOpen: true,
            systemPanelPinned: true,
            expandedSystemTreeNodes: {
                "systems-root": true
            },
            activeSystemId: null,
            activeGroupKey: null,
            activeGroupMemberIds: [],
            preferredSystemId: null,
            preferredSelectionKind: "system",
            preferredGroupKey: null,
            restorePreferredSystemAttempted: false,
            systemNameById: {},
            groupByKey: {},
            systemTreeData: null,
            systemTreeLoading: false,
            systemTreeError: null
        };
    }

    return window.PluralBridge.membersUiState;
}

function getSystemsFromPayloadForTree(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.systems)) {
        return payload.systems;
    }

    return [];
}

function getSystemParentId(system) {
    if (!system) {
        return null;
    }

    if (system.parentSystemId) {
        return String(system.parentSystemId);
    }

    if (system.systemParentId) {
        return String(system.systemParentId);
    }

    if (system.parentId) {
        return String(system.parentId);
    }

    if (system.parentSystem && system.parentSystem.systemId) {
        return String(system.parentSystem.systemId);
    }

    return null;
}

function getSystemName(system) {
    if (system && system.systemName) {
        return system.systemName;
    }

    return "(unnamed system)";
}

function getSystemGroups(system) {
    if (system && Array.isArray(system.groups)) {
        return system.groups;
    }

    if (system && Array.isArray(system.systemGroups)) {
        return system.systemGroups;
    }

    return [];
}

function getGroupName(group) {
    if (group && group.groupName) {
        return group.groupName;
    }

    if (group && group.name) {
        return group.name;
    }

    return "(unnamed group)";
}

function getGroupParentId(group) {
    if (!group) {
        return null;
    }

    if (group.parentGroupId) {
        return String(group.parentGroupId);
    }

    if (group.parentId) {
        return String(group.parentId);
    }

    return null;
}

function getGroupSourceId(group) {
    if (group && group.sourceGroupId) {
        return String(group.sourceGroupId);
    }

    return null;
}

function getGroupParentSourceId(group) {
    if (group && group.parentSourceGroupId) {
        return String(group.parentSourceGroupId);
    }

    return null;
}

function getGroupMemberIds(group) {
    if (group && Array.isArray(group.memberIds)) {
        return group.memberIds.map(function (memberId) {
            return String(memberId).toLowerCase();
        });
    }

    if (group && Array.isArray(group.members)) {
        return group.members.map(function (member) {
            if (member && member.memberId) {
                return String(member.memberId).toLowerCase();
            }

            return String(member).toLowerCase();
        });
    }

    return [];
}

function toGroupSelectionKey(systemId, groupId) {
    return String(systemId).toLowerCase() + ":" + String(groupId).toLowerCase();
}

function ensureDefaultMembersTreeExpansion(state, activeSystemId) {
    if (!state || !state.systemTreeData) {
        return false;
    }

    if (!state.expandedSystemTreeNodes || typeof state.expandedSystemTreeNodes !== "object") {
        state.expandedSystemTreeNodes = {};
    }

    let changed = false;

    if (state.expandedSystemTreeNodes["systems-root"] !== true) {
        state.expandedSystemTreeNodes["systems-root"] = true;
        changed = true;
    }

    function expandDefaults(node) {
        if (!node) {
            return;
        }

        const children = Array.isArray(node.children) ? node.children : [];
        if (children.length > 0 && !(node.id in state.expandedSystemTreeNodes)) {
            state.expandedSystemTreeNodes[node.id] = true;
            changed = true;
        }

        children.forEach(function (childNode) {
            expandDefaults(childNode);
        });
    }

    expandDefaults(state.systemTreeData);

    if (activeSystemId) {
        const systemExpansionKey = String(activeSystemId);
        if (!(systemExpansionKey in state.expandedSystemTreeNodes)) {
            state.expandedSystemTreeNodes[systemExpansionKey] = true;
            changed = true;
        }
    }

    return changed;
}

function sortSystemTreeNodes(nodes) {
    nodes.sort(function (left, right) {
        return left.name.localeCompare(right.name);
    });

    nodes.forEach(function (node) {
        if (Array.isArray(node.children) && node.children.length > 0) {
            sortSystemTreeNodes(node.children);
        }
    });
}

function buildMembersSystemTree(systems) {
    const nodeById = new Map();
    const systemNameById = {};
    const groupByKey = {};

    systems.forEach(function (system) {
        if (!system || !system.systemId) {
            return;
        }

        const nodeId = String(system.systemId);
        const nodeName = getSystemName(system);
        systemNameById[nodeId.toLowerCase()] = nodeName;

        nodeById.set(nodeId, {
            id: nodeId,
            type: "system",
            name: nodeName,
            system: system,
            children: []
        });
    });

    const roots = [];

    systems.forEach(function (system) {
        if (!system || !system.systemId) {
            return;
        }

        const nodeId = String(system.systemId);
        const node = nodeById.get(nodeId);
        const parentId = getSystemParentId(system);

        if (parentId && nodeById.has(parentId)) {
            nodeById.get(parentId).children.push(node);
        } else {
            roots.push(node);
        }

        const groups = getSystemGroups(system);
        if (groups.length === 0) {
            return;
        }

        const groupNodeById = new Map();
        const groupIdBySourceId = new Map();
        const rootGroups = [];

        groups.forEach(function (group) {
            if (!group || !group.groupId) {
                return;
            }

            const groupId = String(group.groupId);
            const sourceGroupId = getGroupSourceId(group);
            if (sourceGroupId) {
                groupIdBySourceId.set(sourceGroupId.toLowerCase(), groupId);
            }
        });

        groups.forEach(function (group) {
            if (!group || !group.groupId) {
                return;
            }

            const groupId = String(group.groupId);
            const normalizedGroupId = groupId.toLowerCase();
            const groupSelectionKey = toGroupSelectionKey(nodeId, groupId);

            const groupNode = {
                id: "group:" + groupSelectionKey,
                type: "group",
                name: getGroupName(group),
                groupId: groupId,
                systemId: nodeId,
                groupSelectionKey: groupSelectionKey,
                memberIds: getGroupMemberIds(group),
                children: []
            };

            groupNodeById.set(normalizedGroupId, groupNode);
            groupByKey[groupSelectionKey] = groupNode;
        });

        groups.forEach(function (group) {
            if (!group || !group.groupId) {
                return;
            }

            const groupId = String(group.groupId);
            const normalizedGroupId = groupId.toLowerCase();
            const groupNode = groupNodeById.get(normalizedGroupId);
            if (!groupNode) {
                return;
            }
            let parentGroupId = getGroupParentId(group);

            if (!parentGroupId) {
                const parentSourceGroupId = getGroupParentSourceId(group);
                if (parentSourceGroupId) {
                    parentGroupId = groupIdBySourceId.get(parentSourceGroupId.toLowerCase()) || null;
                }
            }

            const normalizedParentGroupId = parentGroupId
                ? String(parentGroupId).toLowerCase()
                : null;

            if (normalizedParentGroupId && groupNodeById.has(normalizedParentGroupId)) {
                groupNodeById.get(normalizedParentGroupId).children.push(groupNode);
            } else {
                rootGroups.push(groupNode);
            }
        });

        sortSystemTreeNodes(rootGroups);

        rootGroups.forEach(function (groupNode) {
            node.children.push(groupNode);
        });
    });

    sortSystemTreeNodes(roots);

    return {
        id: "systems-root",
        type: "root",
        name: "Systems",
        systemNameById: systemNameById,
        groupByKey: groupByKey,
        children: roots
    };
}

function requestMembersSystemTree(state, onComplete) {
    if (state.systemTreeData || state.systemTreeLoading) {
        return;
    }

    const apiClient =
        window.PluralBridge && window.PluralBridge.apiClient
            ? window.PluralBridge.apiClient
            : null;

    if (!apiClient || typeof apiClient.fetchJson !== "function") {
        state.systemTreeError = "System list could not be loaded in this session.";
        return;
    }

    state.systemTreeLoading = true;
    state.systemTreeError = null;

    apiClient.fetchJson("/api/systems")
        .then(function (payload) {
            const systems = getSystemsFromPayloadForTree(payload);
            state.systemTreeData = buildMembersSystemTree(systems);
            state.systemNameById = state.systemTreeData.systemNameById || {};
            state.groupByKey = state.systemTreeData.groupByKey || {};
            state.systemTreeLoading = false;

            if (typeof onComplete === "function") {
                onComplete();
            }
        })
        .catch(function (error) {
            state.systemTreeLoading = false;
            state.systemTreeError = error && error.message
                ? "System list could not be loaded right now (" + error.message + ")."
                : "System list could not be loaded right now.";

            if (typeof onComplete === "function") {
                onComplete();
            }
        });
}

/**
 * Reports whether the tree panel should move without a slide.
 * Reduced motion skips the slide. Phone widths keep the immediate show and hide.
 * @returns {boolean} True when the panel should jump to its target.
 */
function treePanelMotionIsImmediate() {
    if (!window.matchMedia) {
        return false;
    }

    return window.matchMedia("(prefers-reduced-motion: reduce)").matches
        || window.matchMedia("(max-width: 720px)").matches;
}

/**
 * Drops a slide that has not finished. A newer click must not run the old completion.
 * @param {HTMLElement} panel The members tree panel.
 * @returns {void}
 */
function cancelTreePanelMotion(panel) {
    if (panel.treeMotionListener) {
        panel.removeEventListener("transitionend", panel.treeMotionListener);
        panel.treeMotionListener = null;
    }

    panel.treeMotionToken = (panel.treeMotionToken || 0) + 1;
}

/**
 * Sets the pinned or overlay classes. The two modes are not both left on.
 * @param {HTMLElement} panel The members tree panel.
 * @param {boolean} pinned True when the panel reserves a column.
 * @returns {void}
 */
function applyTreePanelMode(panel, pinned) {
    panel.classList.toggle("is-pinned", pinned);
    panel.classList.toggle("is-overlay", !pinned);
}

/**
 * Applies pinned and open state to the tree panel and the toolbar label.
 * The label follows the target. A desktop slide finishes by removing a closed panel from the row.
 * @param {HTMLElement} panel The members tree panel.
 * @param {object} state Members UI state. systemPanelPinned and systemPanelOpen are read.
 * @returns {void}
 */
function syncMembersTreePanel(panel, state) {
    if (!panel || !state) {
        return;
    }

    const pinned = state.systemPanelPinned === true;
    const visible = pinned || state.systemPanelOpen === true;
    const pinButton = panel.querySelector(".member-systems-pin-button");
    if (pinButton) {
        pinButton.setAttribute("aria-pressed", String(pinned));
        pinButton.setAttribute("aria-label", pinned ? "Unpin panel" : "Pin panel");
        pinButton.title = pinned ? "Unpin panel" : "Pin panel";
        const pinIcon = pinButton.querySelector(".member-systems-pin-icon");
        if (pinIcon) {
            pinIcon.classList.toggle("is-unpinned", !pinned);
        }
    }

    const systemsButton = document.querySelector(".member-toolbar .member-toolbar-tree-toggle");
    const membersApi = window.PluralBridge && window.PluralBridge.members
        ? window.PluralBridge.members
        : null;
    if (systemsButton && membersApi && typeof membersApi.setTreeToggleVisible === "function") {
        membersApi.setTreeToggleVisible(systemsButton, visible);
    }

    cancelTreePanelMotion(panel);
    const token = panel.treeMotionToken;
    panel.treeMotionTargetVisible = visible;
    panel.treeMotionPinned = pinned;
    const showing = panel.hidden !== true;

    if (treePanelMotionIsImmediate()) {
        panel.classList.remove("is-collapsed");
        applyTreePanelMode(panel, pinned);
        panel.hidden = !visible;
        return;
    }

    if (visible && showing && !panel.classList.contains("is-collapsed")) {
        applyTreePanelMode(panel, pinned);
        return;
    }

    if (!visible && !showing) {
        panel.classList.remove("is-collapsed");
        applyTreePanelMode(panel, pinned);
        return;
    }

    if (visible) {
        applyTreePanelMode(panel, pinned);
        panel.hidden = false;
        panel.classList.add("is-collapsed");
        panel.getBoundingClientRect();
        panel.classList.remove("is-collapsed");
        return;
    }

    panel.classList.add("is-collapsed");

    /**
     * Removes a closed panel after its own slide. An older token or a different property does nothing.
     * @param {TransitionEvent} event The transition that ended.
     * @returns {void}
     */
    function finishTreePanelClose(event) {
        const expected = panel.classList.contains("is-overlay") ? "transform" : "width";
        if (!event || event.target !== panel || event.propertyName !== expected || panel.treeMotionToken !== token) {
            return;
        }

        panel.removeEventListener("transitionend", finishTreePanelClose);
        if (panel.treeMotionListener === finishTreePanelClose) {
            panel.treeMotionListener = null;
        }

        if (panel.treeMotionTargetVisible) {
            return;
        }

        panel.hidden = true;
        panel.classList.remove("is-collapsed");
        applyTreePanelMode(panel, panel.treeMotionPinned === true);
    }

    panel.treeMotionListener = finishTreePanelClose;
    panel.addEventListener("transitionend", finishTreePanelClose);
}

/**
 * Drops the listeners that close an unpinned tree overlay.
 * @returns {void}
 */
function releaseMembersTreeDismiss() {
    if (membersTreeDismissController) {
        membersTreeDismissController.abort();
        membersTreeDismissController = null;
    }
}

/** Creates the Members toolbar gear and its GUI-only Settings dialog. */
// A browser display preference; the archive flags themselves remain server-owned.
const showArchivedMembersKey = "pb.members.showArchivedMembers";
let showArchivedMembers = false;
try {
    showArchivedMembers = window.localStorage.getItem(showArchivedMembersKey) === "true";
} catch (error) {
    // Keep the default when storage is unavailable.
}

function applyArchivedMemberVisibility(memberList) {
    memberList.classList.toggle("hide-archived-members", !showArchivedMembers);
}

function createMembersSettingsButton(memberList, visibilityChanged) {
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
                showArchivedMembers = checkbox.checked;
                try {
                    window.localStorage.setItem(showArchivedMembersKey, String(showArchivedMembers));
                } catch (error) {
                    // The current display preference still applies.
                }
                applyArchivedMemberVisibility(memberList);
                if (typeof visibilityChanged === "function") visibilityChanged();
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
        checkbox.checked = showArchivedMembers;
        if (!settingsDialog.open) settingsDialog.showModal();
    });
    return settingsButton;
}

function createMembersSystemPanel(state, rerenderMembers, selectSystem, selectGroup) {
    const panel = document.createElement("aside");
    panel.className = "member-systems-panel";

    const isVisible = state.systemPanelPinned || state.systemPanelOpen;

    panel.hidden = !isVisible;

    if (!state.systemPanelPinned) {
        panel.classList.add("is-overlay");
    } else {
        panel.classList.add("is-pinned");
    }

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
    pinButton.setAttribute("aria-pressed", String(state.systemPanelPinned));
    pinButton.setAttribute("aria-label", state.systemPanelPinned ? "Unpin panel" : "Pin panel");
    pinButton.title = state.systemPanelPinned ? "Unpin panel" : "Pin panel";
    pinButton.appendChild(createPinIcon(state.systemPanelPinned));

    pinButton.addEventListener("click", function () {
        if (state.systemPanelPinned) {
            state.systemPanelPinned = false;
            state.systemPanelOpen = false;
        } else {
            state.systemPanelPinned = true;
            state.systemPanelOpen = true;
        }
        if (state.pluralMapNavigator) {
            syncMembersTreePanel(panel, state);
            return;
        }

        writeMembersUiStateToStorage(state);
        rerenderMembers();
    });

    header.appendChild(heading);

    const headerActions = document.createElement("div");
    headerActions.className = "member-systems-header-actions";

    if (state.pluralMapNavigator) {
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
        expandAllButton.addEventListener("click", function () {
            const navigatorView = window.PluralBridge && window.PluralBridge.navigator
                ? window.PluralBridge.navigator
                : null;
            if (navigatorView && typeof navigatorView.toggleAllExpansion === "function") {
                navigatorView.toggleAllExpansion();
            }
        });
        headerActions.appendChild(expandAllButton);
    }

    headerActions.appendChild(pinButton);
    header.appendChild(headerActions);
    panel.appendChild(header);

    const tree = document.createElement("div");
    tree.className = "member-systems-tree";

    if (state.pluralMapNavigator) {
        panel.appendChild(tree);
        return panel;
    }

    if (state.systemTreeLoading) {
        const loading = document.createElement("p");
        loading.className = "output-note";
        loading.textContent = "Loading systems.";
        tree.appendChild(loading);
        panel.appendChild(tree);
        return panel;
    }

    if (state.systemTreeError) {
        const error = document.createElement("p");
        error.className = "output-note";
        error.textContent = state.systemTreeError;
        tree.appendChild(error);
        panel.appendChild(tree);
        return panel;
    }

    if (!state.systemTreeData) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No system structure available yet.";
        tree.appendChild(empty);
        panel.appendChild(tree);
        return panel;
    }

    function createNodeLabel(iconText, labelText) {
        const wrapper = document.createElement("span");
        wrapper.className = "member-tree-node-content";

        const icon = document.createElement("span");
        icon.className = "member-tree-node-icon";
        icon.setAttribute("aria-hidden", "true");
        icon.textContent = iconText;

        const label = document.createElement("span");
        label.className = "member-tree-node-text";
        label.textContent = labelText;

        wrapper.appendChild(icon);
        wrapper.appendChild(label);
        return wrapper;
    }

    function appendNode(node, level) {
        const row = document.createElement("div");
        row.className = "member-system-node-row";
        row.style.setProperty("--system-node-level", String(level));

        const children = Array.isArray(node.children) ? node.children : [];
        const hasChildren = children.length > 0;
        const isExpanded = Boolean(state.expandedSystemTreeNodes[node.id]);

        if (hasChildren) {
            const expandButton = document.createElement("button");
            expandButton.type = "button";
            expandButton.className = "member-system-tree-toggle";
            expandButton.setAttribute("aria-expanded", String(isExpanded));
            expandButton.setAttribute("aria-label", isExpanded ? "Collapse" : "Expand");
            const chevron = document.createElementNS("http://www.w3.org/2000/svg", "svg");
            chevron.setAttribute("class", "member-tree-chevron" + (isExpanded ? " is-expanded" : ""));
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
            expandButton.appendChild(chevron);

            expandButton.addEventListener("click", function () {
                state.expandedSystemTreeNodes[node.id] = !isExpanded;
                writeMembersUiStateToStorage(state);
                rerenderMembers();
            });

            row.appendChild(expandButton);
        } else {
            const spacer = document.createElement("span");
            spacer.className = "member-system-tree-spacer";
            spacer.textContent = "";
            row.appendChild(spacer);
        }

        if (node.type === "system" && node.id !== "systems-root") {
            const selectButton = document.createElement("button");
            selectButton.type = "button";
            selectButton.className = "member-system-node-button";
            selectButton.appendChild(createNodeLabel("◈", node.name));

            if (
                !state.activeGroupKey &&
                state.activeSystemId &&
                String(state.activeSystemId).toLowerCase() === String(node.id).toLowerCase()
            ) {
                selectButton.classList.add("is-active");
                selectButton.setAttribute("aria-current", "true");
            }

            if (typeof selectSystem === "function") {
                selectButton.addEventListener("click", function () {
                    selectSystem(node.id);
                });
            }

            row.appendChild(selectButton);
        } else if (node.type === "group") {
            const selectButton = document.createElement("button");
            selectButton.type = "button";
            selectButton.className = "member-system-node-button member-group-node-button";
            selectButton.appendChild(createNodeLabel("▣", node.name));

            if (
                state.activeGroupKey &&
                String(state.activeGroupKey).toLowerCase() === String(node.groupSelectionKey).toLowerCase()
            ) {
                selectButton.classList.add("is-active");
                selectButton.setAttribute("aria-current", "true");
            }

            if (typeof selectGroup === "function") {
                selectButton.addEventListener("click", function () {
                    selectGroup(node.groupSelectionKey);
                });
            }

            row.appendChild(selectButton);
        } else {
            const label = document.createElement("span");
            label.className = "member-system-node-label";
            label.appendChild(createNodeLabel("☰", node.name));
            row.appendChild(label);
        }

        tree.appendChild(row);

        if (hasChildren && isExpanded) {
            children.forEach(function (childNode) {
                appendNode(childNode, level + 1);
            });
        }
    }

    appendNode(state.systemTreeData, 0);
    panel.appendChild(tree);
    return panel;
}

function createMembersScreenFrame() {
    const wrapper = document.createElement("section");
    wrapper.className = "member-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading member-page-title";
    heading.textContent = "Members";

    const note = document.createElement("p");
    note.className = "output-note";

    // Desktop shows this artwork in the shell header. This copy remains for the phone
    // layout, where that header is not used.
    const logo = document.createElement("img");
    logo.className = "member-brand-logo";
    logUrl("createMembersScreenFrame", "/app/images/pluralbridge-about-logo-smaller.png");
    logo.src = "/app/images/pluralbridge-about-logo-smaller.png";
    logo.alt = "PluralBridge logo";
    logo.addEventListener("error", function () {
        logo.hidden = true;
    });

    const nameplate = document.createElement("img");
    nameplate.className = "member-brand-nameplate";
    logUrl("createMembersScreenFrame", "/app/images/pluralbridge-nameplate.png");
    nameplate.src = "/app/images/pluralbridge-nameplate.png";
    nameplate.alt = "The Plural Bridge";
    nameplate.addEventListener("error", function () {
        nameplate.hidden = true;
    });

    const brand = document.createElement("div");
    brand.className = "member-screen-brand";
    brand.appendChild(nameplate);
    brand.appendChild(logo);

    const header = document.createElement("div");
    header.className = "member-screen-header";
    header.appendChild(heading);
    header.appendChild(brand);

    const memberScrollList = document.createElement("div");
    memberScrollList.className = "member-scroll-list";
    applyArchivedMemberVisibility(memberScrollList);

    const membersWorkspace = document.createElement("div");
    membersWorkspace.className = "member-workspace";

    const workspacePhoto = document.createElement("img");
    workspacePhoto.className = "member-workspace-photo";
    logUrl("createMembersScreenFrame", "/app/images/members-workspace-background.jpg");
    workspacePhoto.src = "/app/images/members-workspace-background.jpg";
    workspacePhoto.alt = "";
    workspacePhoto.setAttribute("aria-hidden", "true");
    membersWorkspace.appendChild(workspacePhoto);

    const memberContent = document.createElement("div");
    memberContent.className = "member-content-stack";
    memberContent.appendChild(memberScrollList);
    membersWorkspace.appendChild(memberContent);

    return {
        wrapper: wrapper,
        header: header,
        heading: heading,
        note: note,
        logo: logo,
        memberScrollList: memberScrollList,
        membersWorkspace: membersWorkspace,
        memberContent: memberContent
    };
}

function renderMembers(payload) {
    const membersUiState = getMembersUiState();
    membersUiState.pluralMapNavigator = false;
    ensureMembersUiStateLoaded(membersUiState, function () {
        renderMembers(payload);
    });

    // Keep the initial static loading shell visible until saved state is loaded.
    if (!membersUiStorageLoaded) {
        updateSessionStatus();
        return;
    }

    clearOutput();

    const sourceMembers = getMembersFromPayload(payload);
    const screen = createMembersScreenFrame();
    const wrapper = screen.wrapper;
    const note = screen.note;
    const memberScrollList = screen.memberScrollList;
    const membersWorkspace = screen.membersWorkspace;
    const memberContent = screen.memberContent;

    const payloadSystemId =
        payload && payload.systemId
            ? String(payload.systemId)
            : null;

    if (payloadSystemId) {
        membersUiState.activeSystemId = payloadSystemId;
    }

    const payloadSelectionKind =
        payload && payload.selectionKind === "group" ? "group" : "system";
    const payloadGroupKey =
        payload && payload.groupSelectionKey
            ? String(payload.groupSelectionKey).toLowerCase()
            : null;
    const payloadGroupMemberIds = Array.isArray(payload && payload.groupMemberIds)
        ? payload.groupMemberIds.map(function (memberId) {
            return String(memberId).toLowerCase();
        })
        : null;

    if (payloadSelectionKind === "group" && payloadGroupKey) {
        membersUiState.activeGroupKey = payloadGroupKey;
        membersUiState.preferredSelectionKind = "group";
        membersUiState.preferredGroupKey = payloadGroupKey;
    } else if (payloadSelectionKind === "system") {
        membersUiState.activeGroupKey = null;
    }

    if (
        membersUiStorageLoaded &&
        !membersUiState.restorePreferredSystemAttempted &&
        membersUiState.preferredSelectionKind === "group" &&
        membersUiState.preferredGroupKey
    ) {
        const preferredGroupKey = String(membersUiState.preferredGroupKey).toLowerCase();
        const hasPreferredGroupNode =
            membersUiState.groupByKey &&
            membersUiState.groupByKey[preferredGroupKey];

        if (hasPreferredGroupNode) {
            membersUiState.restorePreferredSystemAttempted = true;
            selectMembersGroup(preferredGroupKey);
            return;
        }

        if (
            !membersUiState.systemTreeData &&
            !membersUiState.systemTreeLoading &&
            !membersUiState.systemTreeError
        ) {
            requestMembersSystemTree(membersUiState, function () {
                renderMembers(payload);
            });
            return;
        }

        membersUiState.restorePreferredSystemAttempted = true;
        if (membersUiState.preferredSystemId) {
            selectMembersSystem(membersUiState.preferredSystemId);
            return;
        }

        return;
    }

    if (
        membersUiStorageLoaded &&
        !membersUiState.restorePreferredSystemAttempted &&
        membersUiState.preferredSelectionKind !== "group" &&
        membersUiState.preferredSystemId &&
        payloadSystemId &&
        membersUiState.preferredSystemId.toLowerCase() !== payloadSystemId.toLowerCase()
    ) {
        membersUiState.restorePreferredSystemAttempted = true;
        selectMembersSystem(membersUiState.preferredSystemId);
        return;
    }

    if (
        membersUiStorageLoaded &&
        payloadSystemId &&
        !membersUiState.preferredSystemId
    ) {
        membersUiState.preferredSystemId = payloadSystemId;
        writeMembersUiStateToStorage(membersUiState);
    }

    let members = sourceMembers;

    if (payloadSelectionKind === "group" && payloadGroupMemberIds) {
        const selectedMemberIdSet = new Set(payloadGroupMemberIds);
        members = sourceMembers.filter(function (member) {
            return (
                member &&
                member.memberId &&
                selectedMemberIdSet.has(String(member.memberId).toLowerCase())
            );
        });
    }

    note.textContent = members.length + " members returned.";

    const focusedSystemId = payloadSystemId || membersUiState.activeSystemId || null;
    const focusedSystemName =
        focusedSystemId && membersUiState.systemNameById
            ? membersUiState.systemNameById[String(focusedSystemId).toLowerCase()] || "(unknown system)"
            : null;
    const focusedGroupName =
        payloadSelectionKind === "group" &&
        payloadGroupKey &&
        membersUiState.groupByKey &&
        membersUiState.groupByKey[payloadGroupKey]
            ? membersUiState.groupByKey[payloadGroupKey].name || "(unnamed group)"
            : null;

    const focusNotes = document.createElement("div");
    focusNotes.className = "member-focus-notes";

    const focusSystemNote = document.createElement("p");
    focusSystemNote.className = "output-note member-focus-note";
    focusSystemNote.textContent = focusedSystemName
        ? "Focused system: " + focusedSystemName
        : "Focused system:";
    if (!focusedSystemName) {
        focusSystemNote.classList.add("is-placeholder");
    }
    focusNotes.appendChild(focusSystemNote);

    const focusGroupNote = document.createElement("p");
    focusGroupNote.className = "output-note member-focus-note";
    focusGroupNote.textContent = focusedGroupName
        ? "Focused group: " + focusedGroupName
        : "Focused group:";
    if (!focusedGroupName) {
        focusGroupNote.classList.add("is-placeholder");
    }
    focusNotes.appendChild(focusGroupNote);

    const showSystemsPanel =
        membersUiState.systemPanelPinned ||
        membersUiState.systemPanelOpen;

    if (
        showSystemsPanel &&
        !membersUiState.systemTreeData &&
        !membersUiState.systemTreeLoading &&
        !membersUiState.systemTreeError
    ) {
        requestMembersSystemTree(membersUiState, function () {
            renderMembers(payload);
        });
    }

    if (membersUiState.systemTreeData) {
        const expansionChanged = ensureDefaultMembersTreeExpansion(
            membersUiState,
            payloadSystemId || membersUiState.activeSystemId
        );

        if (expansionChanged) {
            writeMembersUiStateToStorage(membersUiState);
        }
    }

    wrapper.appendChild(screen.header);
    wrapper.appendChild(note);
    wrapper.appendChild(focusNotes);

    function refreshMembersFromApi() {
        return window.PluralBridge.apiClient.readMembers()
            .then(function (payload) {
                renderMembers(payload);
                return payload;
            });
    }

    function setMembersSystemContext(systemId) {
        selectedSystemId = systemId;

        if (
            window.PluralBridge &&
            window.PluralBridge.apiClient &&
            typeof window.PluralBridge.apiClient.setCurrentSystemId === "function"
        ) {
            window.PluralBridge.apiClient.setCurrentSystemId(systemId);
        }

        membersUiState.activeSystemId = String(systemId);
    }

    function selectMembersSystem(systemId) {
        if (!systemId) {
            return;
        }

        setMembersSystemContext(systemId);

        if (!membersUiState.systemPanelPinned) {
            membersUiState.systemPanelOpen = false;
        }

        writeMembersUiStateToStorage(membersUiState);

        refreshMembersFromApi()
            .then(function (membersPayload) {
                renderMembers(Object.assign({}, membersPayload, {
                    selectionKind: "system"
                }));
            })
            .catch(function (error) {
                renderPayload({
                    phase: "Phase 2B",
                    canWrite: false,
                    action: "members",
                    error: error && error.name ? error.name : "Error",
                    message: error && error.message ? error.message : "System switch failed."
                });
            });
    }

    function selectMembersGroup(groupSelectionKey) {
        if (!groupSelectionKey || !membersUiState.groupByKey) {
            return;
        }

        const normalizedGroupKey = String(groupSelectionKey).toLowerCase();
        const groupNode = membersUiState.groupByKey[normalizedGroupKey];

        if (!groupNode || !groupNode.systemId) {
            return;
        }

        const normalizedSystemId = String(groupNode.systemId);
        const groupMemberIds = Array.isArray(groupNode.memberIds)
            ? groupNode.memberIds
            : [];

        setMembersSystemContext(normalizedSystemId);
        membersUiState.activeGroupKey = normalizedGroupKey;
        membersUiState.activeGroupMemberIds = groupMemberIds;
        membersUiState.preferredSystemId = normalizedSystemId;
        membersUiState.preferredSelectionKind = "group";
        membersUiState.preferredGroupKey = normalizedGroupKey;
        membersUiState.restorePreferredSystemAttempted = true;

        if (!membersUiState.systemPanelPinned) {
            membersUiState.systemPanelOpen = false;
        }

        writeMembersUiStateToStorage(membersUiState);

        refreshMembersFromApi()
            .then(function (membersPayload) {
                renderMembers(Object.assign({}, membersPayload, {
                    selectionKind: "group",
                    groupSelectionKey: normalizedGroupKey,
                    groupMemberIds: groupMemberIds
                }));
            })
            .catch(function (error) {
                renderPayload({
                    phase: "Phase 2B",
                    canWrite: false,
                    action: "members",
                    error: error && error.name ? error.name : "Error",
                    message: error && error.message ? error.message : "Group switch failed."
                });
            });
    }

    if (
        window.PluralBridge &&
        window.PluralBridge.members &&
        typeof window.PluralBridge.members.createMemberToolbar === "function"
    ) {
        function rerenderMembers() {
            renderMembers(payload);
        }

        function toggleSystemPanel() {
            const treeWasVisible = Boolean(
                membersUiState.systemPanelPinned || membersUiState.systemPanelOpen
            );
            if (treeWasVisible) {
                membersUiState.systemPanelPinned = false;
                membersUiState.systemPanelOpen = false;
            } else {
                membersUiState.systemPanelOpen = true;
            }

            writeMembersUiStateToStorage(membersUiState);
            rerenderMembers();
        }

        wrapper.appendChild(window.PluralBridge.members.createMemberToolbar({
            settingsButton: createMembersSettingsButton(memberScrollList),
            toggleSystemPanel: toggleSystemPanel,
            isSystemPanelOpen: showSystemsPanel
        }));
    }

    if (members.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No members were returned.";
        memberScrollList.appendChild(empty);
    } else {
        members.forEach(function (member) {
            memberScrollList.appendChild(window.PluralBridge.createMemberAccordion(member));
        });
    }

    membersWorkspace.insertBefore(
        createMembersSystemPanel(
            membersUiState,
            function () {
                renderMembers(payload);
            },
            selectMembersSystem,
            selectMembersGroup
        ),
        memberContent
    );
    wrapper.appendChild(membersWorkspace);

    output.appendChild(wrapper);
    updateSessionStatus();
}

function getFrontHistoryFromPayload(payload) {
    if (Array.isArray(payload)) {
        return payload;
    }

    if (payload && Array.isArray(payload.frontHistory)) {
        return payload.frontHistory;
    }

    return [];
}

function getFrontHistoryName(record) {
    return record && record.memberDisplayName ? record.memberDisplayName : "(unknown member)";
}

function formatFrontHistoryTime(value) {
    if (!value) {
        return "";
    }

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
        return "";
    }

    return window.PluralBridge.accountTimeZone.format(date);
}

function getFrontHistoryTimeRange(record) {
    const start = formatFrontHistoryTime(record.startTimeMs);

    if (record.isLive) {
        return start ? start + " – Live" : "Live";
    }

    const end = formatFrontHistoryTime(record.endTimeMs);

    if (start && end) {
        return start + " – " + end;
    }

    if (start) {
        return start;
    }

    return "No time recorded";
}

function createFrontHistoryAccordion(record) {
    const details = document.createElement("details");
    details.className = "front-history-card";

    const summary = document.createElement("summary");
    summary.className = "front-history-summary";

    const name = document.createElement("span");
    name.className = "front-history-name";
    name.textContent = getFrontHistoryName(record);

    const timeRange = document.createElement("span");
    timeRange.className = "front-history-time";
    window.PluralBridge.accountTimeZone.bind(timeRange, function () {
        return getFrontHistoryTimeRange(record);
    });

    const chevron = document.createElement("span");
    chevron.className = "front-history-chevron";
    chevron.setAttribute("aria-hidden", "true");
    chevron.textContent = "v";

    summary.appendChild(name);
    summary.appendChild(timeRange);
    summary.appendChild(chevron);
    details.appendChild(summary);

    const jsonBlock = document.createElement("pre");
    jsonBlock.className = "front-history-json json-output";
    jsonBlock.textContent = JSON.stringify(record, null, 2);

    details.appendChild(jsonBlock);

    return details;
}

function renderFrontHistory(payload) {
    clearOutput();

    const records = getFrontHistoryFromPayload(payload);

    const wrapper = document.createElement("section");
    wrapper.className = "front-history-list";

    const heading = document.createElement("h2");
    heading.className = "output-heading";
    heading.textContent = "Front History";

    const note = document.createElement("p");
    note.className = "output-note";
    note.textContent = records.length + " front history records returned from the read-only API.";

    wrapper.appendChild(heading);
    wrapper.appendChild(note);

    if (records.length === 0) {
        const empty = document.createElement("p");
        empty.className = "output-note";
        empty.textContent = "No front history records were returned.";
        wrapper.appendChild(empty);
    } else {
        records.forEach(function (record) {
            wrapper.appendChild(createFrontHistoryAccordion(record));
        });
    }

    output.appendChild(wrapper);
    updateSessionStatus();
}

function apiUrl(endpoint) {
  const base = apiBaseUrl.endsWith("/") ? apiBaseUrl.slice(0, -1) : apiBaseUrl;
  return base + endpoint;
}

async function fetchJson(endpoint) {
  logUrl("fetchJson", apiUrl(endpoint), "GET");
  const response = await fetch(apiUrl(endpoint), {
    headers: {
      Accept: "application/json"
    }
  });

  const responseText = await response.text();
  const payload = responseText ? JSON.parse(responseText) : null;

  if (!response.ok) {
    throw new Error("API request failed with HTTP " + response.status);
  }

  return payload;
}

async function getProofSystemId() {
  if (selectedSystemId) {
    return selectedSystemId;
  }

  const payload = await fetchJson("/api/me");

  const currentSystemId =
    payload &&
    payload.currentSystem &&
    payload.currentSystem.systemId
      ? payload.currentSystem.systemId
      : null;

  const proofSystemId =
    payload &&
    payload.proofSystem &&
    payload.proofSystem.systemId
      ? payload.proofSystem.systemId
      : null;

  if (!currentSystemId && !proofSystemId) {
    throw new Error("No system context was returned by /api/me.");
  }

  // The account's current-system membership context is the authoritative route scope.
  selectedSystemId = currentSystemId || proofSystemId;
  return selectedSystemId;
}

function setContractButtonState(selectedKey) {
  contractButtons.forEach(function(button) {
    button.setAttribute("aria-pressed", String(button.dataset.contract === selectedKey));
  });
}

function setSessionButtonState(selectedAction) {
  sessionButtons.forEach(function(button) {
    button.setAttribute("aria-pressed", String(button.dataset.sessionAction === selectedAction));
  });
}

function getEventTargetElement(event) {
  if (!event) {
    return null;
  }

  if (event.target instanceof Element) {
    return event.target;
  }

  if (event.target && event.target.parentElement instanceof Element) {
    return event.target.parentElement;
  }

  return null;
}

function clearPluralMapDisplay() {
    const navigatorView = window.PluralBridge && window.PluralBridge.navigator
        ? window.PluralBridge.navigator
        : null;

    if (navigatorView && typeof navigatorView.clear === "function") {
        navigatorView.clear();
    }
}

/**
 * Finds the Members screen currently shown in the output.
 * The Session screen is not a Members screen.
 * @returns {HTMLElement|null} The visible Members list, or null.
 */
function mountedMembersView() {
    if (!output) {
        return null;
    }

    const view = output.querySelector(":scope > .member-list");
    if (!view || view.classList.contains("session-screen") || !view.querySelector(".member-workspace")) {
        return null;
    }

    return view;
}

/**
 * Revokes avatar object URLs on the current output and releases the navigator context.
 * A second call releases nothing when the context id is already gone.
 * @returns {void}
 */
function releaseCurrentMembersView() {
    window.PluralBridge.navigatorDemo?.unmount();
    releaseMembersTreeDismiss();
    revokeSurfaceBlobUrls(output);
    clearPluralMapDisplay();
}

/**
 * Revokes blob image URLs still attached to a Members or Session surface.
 * @param {ParentNode|null} root The surface. A missing root does nothing.
 * @returns {void}
 */
function revokeSurfaceBlobUrls(root) {
    if (!root || typeof root.querySelectorAll !== "function" || typeof URL.revokeObjectURL !== "function") {
        return;
    }

    root.querySelectorAll("img").forEach(function (image) {
        const source = image.getAttribute("src") || "";
        if (source.indexOf("blob:") === 0) {
            URL.revokeObjectURL(source);
        }
    });
}

/**
 * Removes the visible output after its blob URLs are revoked.
 * @returns {void}
 */
function discardMembersSurfaces() {
    window.PluralBridge.navigatorDemo?.unmount();
    revokeSurfaceBlobUrls(output);
    if (output) {
        output.replaceChildren();
    }
}

function showMembersWorkspace() {
    const membersUiState = getMembersUiState();
    membersUiState.pluralMapNavigator = true;
    setContractButtonState("members");
    setSessionButtonState(null);

    // Members is already showing. A second click does not mount or load again.
    if (mountedMembersView()) {
        updateSessionStatus();
        return;
    }

    releaseCurrentMembersView();
    clearOutput();

    const screen = createMembersScreenFrame();
    screen.note.hidden = true;

    const panel = createMembersSystemPanel(
        membersUiState,
        function () {},
        null,
        null
    );
    const tree = panel.querySelector(".member-systems-tree");
    screen.membersWorkspace.insertBefore(panel, screen.memberContent);

    let toolbar = null;
    if (
        window.PluralBridge &&
        window.PluralBridge.members &&
        typeof window.PluralBridge.members.createMemberToolbar === "function"
    ) {
        function toggleSystemPanel() {
            const treeWasVisible = Boolean(
                membersUiState.systemPanelPinned || membersUiState.systemPanelOpen
            );
            const navigatorView = window.PluralBridge && window.PluralBridge.navigator
                ? window.PluralBridge.navigator
                : null;
            if (treeWasVisible) {
                if (navigatorView && typeof navigatorView.holdExpansion === "function") {
                    navigatorView.holdExpansion();
                }
                membersUiState.systemPanelPinned = false;
                membersUiState.systemPanelOpen = false;
                writeMembersUiStateToStorage(membersUiState);
            } else {
                membersUiState.systemPanelOpen = true;
            }

            syncMembersTreePanel(panel, membersUiState);

            if (!treeWasVisible && navigatorView && typeof navigatorView.restoreHeldExpansion === "function") {
                navigatorView.restoreHeldExpansion();
            }
        }

        function openAddDialog(mode) {
            const opener = document.activeElement;
            if (typeof window.PluralBridge.members.openAddMemberDialog === "function") {
                window.PluralBridge.members.openAddMemberDialog({
                    opener: opener,
                    mode: mode
                });
            }
        }

        toolbar = window.PluralBridge.members.createMemberToolbar({
            settingsButton: createMembersSettingsButton(screen.memberScrollList, function () {
                window.PluralBridge.navigator?.memberListVisibilityChanged();
            }),
            toggleSystemPanel: toggleSystemPanel,
            toggleAddMember: function () {
                openAddDialog("member");
            },
            toggleAddGroup: function () {
                openAddDialog("group");
            },
            toggleAddPlace: function () {
                openAddDialog("place");
            },
            toggleAddSystem: function () {
                openAddDialog("system");
            },
            toggleAddRelationship: function () {
                openAddDialog("relationship");
            },
            isSystemPanelOpen: membersUiState.systemPanelPinned || membersUiState.systemPanelOpen
        });
    }

    screen.wrapper.appendChild(screen.header);
    if (toolbar) {
        screen.wrapper.appendChild(toolbar);
    }
    screen.wrapper.appendChild(screen.membersWorkspace);
    output.appendChild(screen.wrapper);
    updateSessionStatus();

    releaseMembersTreeDismiss();
    membersTreeDismissController = new AbortController();
    const dismissSignal = membersTreeDismissController.signal;

    /**
     * Closes the tree when it is an unpinned overlay. A pinned panel stays in the row.
     * @returns {void}
     */
    function closeUnpinnedTree() {
        if (membersUiState.systemPanelPinned === true || membersUiState.systemPanelOpen !== true) {
            return;
        }

        membersUiState.systemPanelOpen = false;
        writeMembersUiStateToStorage(membersUiState);
        syncMembersTreePanel(panel, membersUiState);
    }

    panel.addEventListener("click", function (event) {
        const target = event.target;
        if (!target || typeof target.closest !== "function" || !target.closest(".member-system-node-button")) {
            return;
        }

        closeUnpinnedTree();
    }, { signal: dismissSignal });

    document.addEventListener("pointerdown", function (event) {
        if (membersUiState.systemPanelPinned === true || panel.hidden) {
            return;
        }

        const target = event.target;
        if (!target || typeof target.closest !== "function") {
            return;
        }

        if (target.closest(".member-systems-panel") || target.closest(".member-toolbar-tree-toggle") ||
            target.closest(".member-toolbar-settings") || target.closest(".member-tree-settings-dialog")) {
            return;
        }

        closeUnpinnedTree();
    }, { capture: true, signal: dismissSignal });

    const navigatorView = window.PluralBridge && window.PluralBridge.navigator
        ? window.PluralBridge.navigator
        : null;

    if (!navigatorView || typeof navigatorView.mount !== "function" || !tree) {
        if (tree) {
            const unavailable = document.createElement("p");
            unavailable.className = "navigator-status navigator-status-error";
            unavailable.textContent = "The plural map display is not available.";
            tree.appendChild(unavailable);
        }
        return;
    }

    navigatorView.mount({
        tree: tree,
        detail: screen.memberScrollList
    });
}

async function renderContract(key) {
  const endpointBuilder = endpointBuilders[key];
  const generation = ++contractRenderGeneration;

  setContractButtonState(key);
  setSessionButtonState(null);

  if (key === "members") {
      showMembersWorkspace();
      return;
  }

  // Leaving Members releases its context. Session and every other contract start from an empty output.
  releaseCurrentMembersView();

  if (key === "navigatorDemo") {
    clearOutput();
    window.PluralBridge.navigatorDemo.render(output);
    updateSessionStatus();
    return;
  }

  if (!endpointBuilder) {
    renderPayload({
      phase: "Phase 2B",
      canWrite: false,
      error: "Unknown read-only action",
      action: key
    });
    return;
  }

  // Keep loading payload hidden during normal use; enable only for explicit debugging.
  if (window.PluralBridge && window.PluralBridge.showDebugLoading === true) {
    renderPayload({
      phase: "Phase 2B",
      canWrite: false,
      action: key,
      status: "loading"
    });
  }

  try {
      const endpoint = await endpointBuilder();
      const payload = await fetchJson(endpoint);

      if (generation !== contractRenderGeneration) {
          return;
      }

      if (key === "me") {
          renderMe(payload);
      } else if (key === "sourceSystems") {
          renderSourceSystems(payload);
      } else if (key === "importBatches") {
          renderImportBatches(payload);
      } else if (key === "systems") {
          renderSystems(payload);
      } else if (key === "privacyBuckets") {
          renderPrivacyBuckets(payload);
      } else if (key === "customFields") {
          renderCustomFields(payload);
      } else if (key === "members") {
          renderMembers(payload);
      } else if (key === "frontHistory") {
          renderFrontHistory(payload);
      } else if (key === "sourceRecords") {
          renderSourceRecords(payload);
      } else if (key === "sourceIdMappings") {
          renderSourceIdMappings(payload);
      } else if (key === "importMetadata") {
          renderImportMetadata(payload);
      } else {
          renderPayload(payload);
      }
  } catch (error) {
    if (generation !== contractRenderGeneration) {
      return;
    }

    renderPayload({
      phase: "Phase 2B",
      canWrite: false,
      action: key,
      error: error.name || "Error",
      message: error.message
    });
  }
}

function renderFrozenSessionAction(action) {
  setContractButtonState(null);
  setSessionButtonState(action);
  renderPayload({
    phase: "Phase 2B",
    action: action,
    canWrite: false,
    status: "Phase 3A login/session contract is frozen while Phase 2B completes the database-backed read-only surface."
  });
}

async function logout() {
  // A Session or Members response still in flight must not paint after this click.
  contractRenderGeneration += 1;

  const membersApi = window.PluralBridge && window.PluralBridge.members
    ? window.PluralBridge.members
    : null;
  if (membersApi && typeof membersApi.closeAddMemberDialog === "function") {
    membersApi.closeAddMemberDialog();
  }
  if (membersApi && typeof membersApi.releaseHeldAccountMemory === "function") {
    membersApi.releaseHeldAccountMemory();
  }

  const navigatorView = window.PluralBridge && window.PluralBridge.navigator
    ? window.PluralBridge.navigator
    : null;
  // Revoke while the card images are still in the document. Clear then aborts reads and releases the context.
  revokeSurfaceBlobUrls(output);
  clearPluralMapDisplay();
  if (navigatorView && typeof navigatorView.forgetSignedInNavigation === "function") {
    navigatorView.forgetSignedInNavigation();
  }
  discardMembersSurfaces();

  try {
    logUrl("logout", "/logout", "POST");
    const response = await fetch("/logout", {
      method: "POST",
      credentials: "same-origin"
    });

    if (response.redirected) {
      logUrl("logout", response.url);
      window.location.href = response.url;
      return;
    }

    logUrl("logout", "/login");
    window.location.href = "/login";
  } catch (error) {
    renderPayload({
      phase: "Phase 2B",
      action: "logout",
      canWrite: false,
      error: error.name || "Error",
      message: error.message
    });
  }
}

if (loginForm) {
    loginForm.addEventListener("submit", function (event) {
        event.preventDefault();
        renderFrozenSessionAction("login");
    });
}

document.addEventListener("click", function (event) {
    const targetElement = getEventTargetElement(event);
    const placeholderButton = targetElement
        ? targetElement.closest("[data-shell-placeholder]")
        : null;

    if (placeholderButton) {
        releaseCurrentMembersView();

        const placeholderRoute = placeholderButton.dataset.shellPlaceholder || "";
        // The shell owns this sample-only route; release the previous Members view above.
        if (placeholderRoute === "fronting-demo") return;
        const accountScreens =
            window.PluralBridge && window.PluralBridge.accountScreens
                ? window.PluralBridge.accountScreens
                : null;

        if (
            accountScreens &&
            typeof accountScreens.render === "function" &&
            accountScreens.render(placeholderRoute)
        ) {
            return;
        }

        renderSelectionNote((placeholderButton.textContent || "").trim());
        return;
    }

    const contractButton = targetElement
        ? targetElement.closest("[data-contract]")
        : null;

    if (contractButton) {
        event.preventDefault();
        renderContract(contractButton.dataset.contract);
        return;
    }

    const sessionButton = targetElement
        ? targetElement.closest("[data-session-action]")
        : null;

    if (sessionButton) {
        event.preventDefault();

        const action = sessionButton.dataset.sessionAction;

        if (action === "logout") {
            logout();
            return;
        }

        if (action !== "login") {
            renderFrozenSessionAction(action);
        }
    }
}); 

updateSessionStatus();
