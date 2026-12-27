/**
 * Browser calls for the legacy current-system member routes and the signed-in account's anchor member routes.
 * Depends on window.PluralBridge and fetch. Save failures reject with the server's error text when the body can be read. This file does not track card drafts.
 */
window.PluralBridge = window.PluralBridge || {};

/**
 * Builds the shared API client and returns the same object if one was already installed.
 * @returns {object} The client, with the route functions assigned.
 */
window.PluralBridge.apiClient = (function () {
    const client = window.PluralBridge.apiClient || {};

    let currentSystemId = null;

    /**
     * Returns the endpoint unchanged. Callers pass a path that already includes its query.
     * @param {string} endpoint Path beginning with /api.
     * @returns {string} The same endpoint.
     */
    function apiUrl(endpoint) {
        return endpoint;
    }

    /**
     * Removes a stored anchor name from one logged URL.
     * A present anchorName is replaced with the objectId GUID. Without an objectId, the logged value is empty. Other path and query components stay in place. The fetch URL is not passed through this function.
     * @param {string} constructed Request path that may include a query.
     * @returns {string} The path to log. A path without anchorName is returned unchanged.
     */
    function redactLoggedAnchorName(constructed) {
        const path = String(constructed);
        const queryIndex = path.indexOf("?");
        if (queryIndex < 0) {
            return path;
        }

        const params = new URLSearchParams(path.slice(queryIndex + 1));
        if (!params.has("anchorName")) {
            return path;
        }

        const objectId = params.get("objectId");
        params.set("anchorName", objectId ? objectId : "");
        return path.slice(0, queryIndex + 1) + params.toString();
    }

    /**
     * Writes one request URL when log-urls is enabled.
     * The logged relative and absolute URLs both come from the redacted path. The endpoint and method passed to fetch stay the same.
     * @param {string} operation Request function that built the URL.
     * @param {string} constructed Path returned by apiUrl.
     * @param {string} method HTTP method sent with the request.
     * @returns {void}
     */
    function logUrl(operation, constructed, method) {
        const diagnostics = window.PluralBridge && window.PluralBridge.diagnostics;
        if (diagnostics && typeof diagnostics.logUrl === "function") {
            diagnostics.logUrl(operation, redactLoggedAnchorName(constructed), method);
        }
    }

    /**
     * Sends one same-origin JSON request.
     * A non-OK status rejects. A non-empty body is parsed as JSON, so invalid JSON also rejects. An empty body fulfills with null.
     * @param {string} endpoint Path passed through apiUrl.
     * @param {object} [options] method, headers, body, and signal. Omitted options use GET and no body. A signal abort rejects the fetch.
     * @returns {Promise<object|null>} The parsed JSON body when the response is OK.
     * @throws {Error} When the status is not OK. The message includes the status and does not read payload.error.
     * @throws {SyntaxError} When a non-empty body is not JSON.
     */
    async function fetchJson(endpoint, options) {
        const requestOptions = options || {};
        const headers = requestOptions.headers || {};

        logUrl("fetchJson", apiUrl(endpoint), requestOptions.method || "GET");
        const response = await fetch(apiUrl(endpoint), {
            method: requestOptions.method || "GET",
            credentials: "same-origin",
            headers: Object.assign({
                Accept: "application/json"
            }, headers),
            body: requestOptions.body,
            signal: requestOptions.signal
        });

        if (typeof requestOptions.onResponse === "function") {
            requestOptions.onResponse(response);
        }

        const responseText = await response.text();
        if (typeof requestOptions.onBody === "function") {
            requestOptions.onBody();
        }

        let payload = null;

        if (responseText) {
            payload = JSON.parse(responseText);
        }

        if (typeof requestOptions.onParsed === "function") {
            requestOptions.onParsed();
        }

        if (!response.ok) {
            throw new Error("API request failed with HTTP " + response.status);
        }

        return payload;
    }

    /**
     * Returns the cached current-system id, or reads it once from the legacy proof endpoint.
     * The first id found on currentSystem is kept. proofSystem is used only when currentSystem has no id. Later calls do not read /api/me again.
     * @returns {Promise<string>} The system id.
     * @throws {Error} When neither source has a system id, or when the proof request fails.
     */
    async function getCurrentSystemId() {
        if (currentSystemId) {
            return currentSystemId;
        }

        const payload = await fetchJson("/api/me");

        if (payload && payload.currentSystem && payload.currentSystem.systemId) {
            currentSystemId = payload.currentSystem.systemId;
            return currentSystemId;
        }

        if (payload && payload.proofSystem && payload.proofSystem.systemId) {
            currentSystemId = payload.proofSystem.systemId;
            return currentSystemId;
        }

        throw new Error("No current system was returned by /api/me.");
    }

    /**
     * Reads members for the cached current system. This is the legacy list, not the selected anchor.
     * @returns {Promise<object|null>} The members payload from the current-system route.
     * @throws {Error} When no current system can be resolved or the request fails.
     */
    async function readMembers() {
        const systemId = await getCurrentSystemId();

        return await fetchJson("/api/systems/" + encodeURIComponent(systemId) + "/members");
    }

    /**
     * Replaces the cached current-system id used by the legacy member routes.
     * @param {string} systemId The id to cache. A falsy value clears the cache.
     * @returns {void}
     */
    function setCurrentSystemId(systemId) {
        currentSystemId = systemId || null;
    }

    /**
     * Reads member profiles for one named anchor on the signed-in account.
     * objectId asks for placement, fronting, and avatar fields. branch is the selected occurrence chain. signal drops a load that a newer selection has already replaced.
     * A missing objectId or branch is omitted from the query. The server still receives a branch on its own default when this client sends one.
     * @param {string} objectType Anchor type sent as the objectType query.
     * @param {string} anchorName Anchor display name.
     * @param {AbortSignal} [signal] Abort signal for this load. Abort rejects the returned promise.
     * @param {string} [objectId] Selected anchor id. Falsy values are not sent.
     * @param {string} [branch] Selected occurrence chain. Falsy values are not sent.
     * @returns {Promise<object|Array|null>} The profile response. The caller checks that a successful overlay is an array.
     * @throws {Error} When the HTTP status is not OK.
     */
    async function readAnchorMemberProfiles(objectType, anchorName, signal, objectId, branch) {
        const query = new URLSearchParams();
        query.set("objectType", objectType);
        query.set("anchorName", anchorName);
        if (objectId) {
            query.set("objectId", objectId);
        }
        if (branch) {
            query.set("branch", branch);
        }

        return await fetchJson("/api/me/anchor-member-profiles?" + query.toString(), {
            signal: signal
        });
    }

    /**
     * Reads direct member cards for one anchor occurrence in a retained workspace context.
     * The server derives the anchor and branch. This request does not send an avatar route and does not include one in the response.
     * @param {string} contextId Opaque context id from the workspace-tree response.
     * @param {string} occurrence Selected anchor path.
     * @param {AbortSignal} [signal] Abort signal for this load. Abort rejects the returned promise.
     * @param {number} [skip] Unique direct members to pass over. Omitted or zero requests the first window.
     * @param {string|null} [profileId] Run id for the workspace open's first window. A later window does not send it.
     * @param {{onResponse: function, bodyReceived: function, jsonParsed: function}|null} [profileMarks] First-page timing hooks. A later window ignores them.
     * @returns {Promise<Array|object|null>} The card array. The caller checks that a successful body is an array.
     * @throws {Error} When the HTTP status is not OK.
     */
    async function readWorkspaceMemberDetails(contextId, occurrence, signal, skip, profileId, profileMarks) {
        const query = new URLSearchParams();
        query.set("occurrence", occurrence || "");
        const memberSkip = skip > 0 ? skip : 0;
        query.set("skip", String(memberSkip));
        const headers = {};
        const marks = memberSkip === 0 ? profileMarks : null;
        if (memberSkip === 0 && profileId) {
            headers["X-PB-Workspace-Profile-Id"] = profileId;
        }

        return await fetchJson(
            "/api/me/workspace-tree/" + encodeURIComponent(contextId) + "/member-details?" + query.toString(),
            {
                signal: signal,
                headers: headers,
                onResponse: marks && marks.onResponse,
                onBody: marks && marks.bodyReceived,
                onParsed: marks && marks.jsonParsed
            }
        );
    }

    /**
     * Reads one page of avatar bytes for the same occurrence and skip as the member cards.
     * The server authorizes that page before it returns images. A null image leaves the card placeholder.
     * @param {string} contextId Opaque context id from the workspace-tree response.
     * @param {string} occurrence Selected anchor path.
     * @param {AbortSignal} [signal] Abort signal for this load. Abort rejects the returned promise.
     * @param {string|null} [profileId] Run id captured for the workspace open. Omitted sends no profiling header. A later page omits it.
     * @param {{onResponse: function, bodyReceived: function, jsonParsed: function}|null} [profileMarks] First-batch timing hooks. Omitted sends the request without them.
     * @param {number} [skip] Unique direct members to pass over. Omitted or zero requests the first window.
     * @returns {Promise<Array|object|null>} The image array. The caller checks that a successful body is an array.
     * @throws {Error} When the HTTP status is not OK.
     */
    async function readWorkspaceMemberAvatars(contextId, occurrence, signal, profileId, profileMarks, skip) {
        const query = new URLSearchParams();
        query.set("occurrence", occurrence || "");
        const avatarSkip = skip > 0 ? skip : 0;
        query.set("skip", String(avatarSkip));
        const headers = {};
        if (profileId) {
            headers["X-PB-Workspace-Profile-Id"] = profileId;
        }

        return await fetchJson(
            "/api/me/workspace-tree/" + encodeURIComponent(contextId) + "/member-avatars?" + query.toString(),
            {
                signal: signal,
                headers: headers,
                onResponse: profileMarks && profileMarks.onResponse,
                onBody: profileMarks && profileMarks.bodyReceived,
                onParsed: profileMarks && profileMarks.jsonParsed
            }
        );
    }

    /**
     * Puts one anchor profile save. Failure rejects. It is not converted into a saved:false object.
     * An unreadable error body still rejects, using the generic message. A readable payload.error is preserved, including an Owner or branch failure.
     * @param {string} memberId Member id in the route. An empty id rejects before the request.
     * @param {object} [memberRequest] Save body. Null or omitted is sent as an empty object. The caller decides which fields are present.
     * @returns {Promise<object|null>} The parsed success body.
     * @throws {Error} When memberId is missing or the status is not OK. error.status is the HTTP status when the response was received.
     */
    async function saveAnchorMemberProfile(memberId, memberRequest) {
        if (!memberId) {
            throw new Error("Member ID is required for member edit.");
        }

        logUrl("saveAnchorMemberProfile", apiUrl("/api/me/anchor-member-profiles/" + encodeURIComponent(memberId)), "PUT");
        const response = await fetch(apiUrl("/api/me/anchor-member-profiles/" + encodeURIComponent(memberId)), {
            method: "PUT",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(memberRequest || {})
        });

        const responseText = await response.text();
        let payload = null;

        if (responseText) {
            try {
                payload = JSON.parse(responseText);
            } catch (parseError) {
                payload = null;
            }
        }

        if (!response.ok) {
            // Keep the server's authorization or validation text. A generic
            // message would hide a missing Owner grant.
            const message = payload && payload.error
                ? String(payload.error)
                : "Member could not be saved.";
            const error = new Error(message);
            error.status = response.status;
            throw error;
        }

        return payload;
    }

    /**
     * Creates one member on the selected anchor.
     * The body already contains that anchor, its branch, the profile fields, and any avatar. This function does not read the current system and does not follow the create with a profile save.
     * @param {object} [memberRequest] JSON body for POST /api/me/anchor-members. Null or omitted is sent as an empty object.
     * @returns {Promise<object|null>} The creation response. The caller requires memberId before reporting success.
     * @throws {Error} When the status is not OK. error.status is the HTTP status when the response was received. The message is payload.error when that text is present.
     */
    async function createAnchorMember(memberRequest) {
        logUrl("createAnchorMember", apiUrl("/api/me/anchor-members"), "POST");
        const response = await fetch(apiUrl("/api/me/anchor-members"), {
            method: "POST",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(memberRequest || {})
        });

        const responseText = await response.text();
        let payload = null;

        if (responseText) {
            try {
                payload = JSON.parse(responseText);
            } catch (parseError) {
                payload = null;
            }
        }

        if (!response.ok) {
            const message = payload && payload.error
                ? String(payload.error)
                : "The member could not be created.";
            const error = new Error(message);
            error.status = response.status;
            throw error;
        }

        return payload;
    }

    /**
     * Puts an immediate Fronting change on its own route. It is not part of the profile Save body.
     * Failure rejects with payload.error when that text is present. The card turns that rejection into a saved:false outcome and keeps the marker.
     * @param {string} memberId Member id in the route. An empty id rejects before the request.
     * @param {object} [frontingRequest] Fronting body, including the selected anchor, branch, and boolean state. Null or omitted is sent as an empty object.
     * @returns {Promise<object|null>} The parsed success body. The caller requires a boolean fronting field.
     * @throws {Error} When memberId is missing or the status is not OK. error.status is the HTTP status when the response was received.
     */
    async function saveMemberFronting(memberId, frontingRequest) {
        if (!memberId) {
            throw new Error("Member ID is required for fronting.");
        }

        logUrl("saveMemberFronting", apiUrl("/api/me/members/" + encodeURIComponent(memberId) + "/fronting"), "PUT");
        const response = await fetch(apiUrl("/api/me/members/" + encodeURIComponent(memberId) + "/fronting"), {
            method: "PUT",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(frontingRequest || {})
        });
        const responseText = await response.text();
        let payload = null;
        if (responseText) {
            try {
                payload = JSON.parse(responseText);
            } catch (parseError) {
                payload = null;
            }
        }

        if (!response.ok) {
            const message = payload && payload.error
                ? String(payload.error)
                : "Fronting could not be saved.";
            const error = new Error(message);
            error.status = response.status;
            throw error;
        }

        return payload;
    }

    /**
     * Updates a member through the legacy current-system route.
     * This path is separate from anchor profile Save. The caller supplies the body. This function does not add a branch.
     * @param {string} memberId Member id in the route. An empty id rejects before the request.
     * @param {object} [memberRequest] JSON body. Null or omitted is sent as an empty object.
     * @returns {Promise<object|null>} The edit response.
     * @throws {Error} When no current system can be resolved, memberId is missing, or the request fails.
     */
    async function editMember(memberId, memberRequest) {
        const systemId = await getCurrentSystemId();

        if (!memberId) {
            throw new Error("Member ID is required for member edit.");
        }

        return await fetchJson("/api/systems/" + encodeURIComponent(systemId) + "/members/" + encodeURIComponent(memberId), {
            method: "PUT",
            headers: {
                "Content-Type": "application/json"
            },
            body: JSON.stringify(memberRequest || {})
        });
    }

    /** Member-owned custom information; the server derives account identity from the session. */
    function memberCustomFieldContext(memberId, anchor) {
        if (!memberId || !anchor?.objectId || !anchor.anchorName || !anchor.branch ||
            !["system", "group", "place"].includes(anchor.objectType)) {
            throw new Error("A member and its selected anchor branch are required.");
        }
        return { anchorObjectType: anchor.objectType, anchorObjectId: anchor.objectId,
            anchorName: anchor.anchorName, branch: anchor.branch };
    }

    function customFieldReceipt(field) {
        if (!field || typeof field.customFieldId !== "string" ||
            !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(field.customFieldId) ||
            field.customFieldId === "00000000-0000-0000-0000-000000000000" ||
            typeof field.fieldName !== "string" || !(field.description === null || typeof field.description === "string") ||
            !(field.rank === null || Number.isInteger(field.rank))) {
            throw new Error("The server did not return a valid custom field.");
        }
        return field;
    }

    async function customFieldRequest(memberId, anchor, method, field, signal) {
        const context = memberCustomFieldContext(memberId, anchor);
        const base = "/api/me/members/" + encodeURIComponent(memberId) + "/custom-fields";
        const fieldId = field?.customFieldId;
        if (["PUT", "DELETE"].includes(method) && !fieldId) throw new Error("A saved custom field ID is required.");
        const path = method === "GET" ? base + "?" + new URLSearchParams(context).toString()
            : base + (fieldId ? "/" + encodeURIComponent(fieldId) : "");
        const write = method !== "GET";
        function uncertain() {
            const error = new Error("The custom field change could not be confirmed. Cancel and reload the fields before retrying.");
            error.uncertain = true;
            return error;
        }
        let response;
        try {
            response = await fetch(apiUrl(path), { method, credentials: "same-origin", signal,
                headers: { Accept: "application/json", ...(write ? { "Content-Type": "application/json" } : {}) },
                ...(write ? { body: JSON.stringify(method === "DELETE" ? context :
                    { ...context, fieldName: field.fieldName, description: field.description }) } : {}) });
        } catch (error) { if (write) throw uncertain(); throw error; }
        if (method === "DELETE" && response.status === 204) return true;
        let payload;
        try { payload = await response.json(); }
        catch { if (write) throw uncertain(); throw new Error("The custom fields response could not be read."); }
        if (!response.ok) {
            if (write && response.status >= 500) throw uncertain();
            const error = new Error(payload?.error || "Custom information could not be loaded or saved.");
            error.status = response.status;
            throw error;
        }
        if (method === "GET") {
            if (!Array.isArray(payload?.customFields)) throw new Error("The server did not return the custom fields list.");
            const rows = payload.customFields.map(customFieldReceipt);
            if (new Set(rows.map(row => row.customFieldId.toLowerCase())).size !== rows.length)
                throw new Error("The server returned duplicate custom fields.");
            return rows;
        }
        if (response.status !== (method === "POST" ? 201 : 200) || method === "DELETE") throw uncertain();
        let saved;
        try { saved = customFieldReceipt(payload?.customField); } catch { throw uncertain(); }
        if (method === "PUT" && saved.customFieldId.toLowerCase() !== String(fieldId).toLowerCase()) throw uncertain();
        return saved;
    }
    client.readMemberCustomFields = (memberId, anchor, signal) => customFieldRequest(memberId, anchor, "GET", null, signal);
    client.saveMemberCustomField = (memberId, anchor, field, signal) =>
        customFieldRequest(memberId, anchor, field.customFieldId ? "PUT" : "POST", field, signal);
    client.deleteMemberCustomField = (memberId, anchor, field, signal) =>
        customFieldRequest(memberId, anchor, "DELETE", field, signal);

    /** Member Notes transport. Validation/authorization errors stay readable to the card. */
    async function memberNotesRequest(memberId, anchor, note, signal) {
        if (!memberId) throw new Error("Member ID is required for Notes.");
        const base = "/api/me/members/" + encodeURIComponent(memberId) + "/notes";
        const context = { anchorObjectType: anchor.objectType, anchorObjectId: anchor.objectId, anchorName: anchor.anchorName, branch: anchor.branch };
        const query = new URLSearchParams(context);
        const path = note ? base + (note.id ? "/" + encodeURIComponent(note.id) : "") : base + "?" + query.toString();
        const response = await fetch(apiUrl(path), {
            method: note ? (note.id ? "PUT" : "POST") : "GET", credentials: "same-origin", signal,
            headers: { Accept: "application/json", ...(note ? { "Content-Type": "application/json" } : {}) },
            ...(note ? { body: JSON.stringify({ ...context, title: note.title, body: note.markdown, expectedRevision: note.expectedRevision }) } : {})
        });
        let payload;
        try { payload = await response.json(); } catch { throw new Error("The Notes server response could not be read."); }
        if (!response.ok) {
            const error = new Error(payload.error || "Notes could not be loaded or saved.");
            error.status = response.status; throw error;
        }
        if (note) {
            if (!payload.note) throw new Error("The server did not confirm the saved note.");
            return payload.note;
        }
        if (!Array.isArray(payload.notes)) throw new Error("The server did not return the Notes list.");
        return payload.notes;
    }
    client.readMemberNotes = (memberId, anchor, signal) => memberNotesRequest(memberId, anchor, null, signal);
    client.saveMemberNote = (memberId, anchor, note) => memberNotesRequest(memberId, anchor, note);

    /** Delete a persisted note in its selected anchor context. Only HTTP 204 confirms deletion. */
    client.deleteMemberNote = async function (memberId, anchor, note) {
        if (!memberId || !note?.id || !/^[0-9a-f]{64}$/i.test(note.revision || "")) {
            throw new Error("A member ID, saved note ID and revision are required for note deletion.");
        }
        if (!anchor?.objectType || !anchor.objectId || !anchor.anchorName || !anchor.branch) {
            throw new Error("A selected anchor and branch are required for note deletion.");
        }
        const path = "/api/me/members/" + encodeURIComponent(memberId) + "/notes/" + encodeURIComponent(note.id);
        let response;
        try {
            response = await fetch(apiUrl(path), {
                method: "DELETE", credentials: "same-origin",
                headers: { Accept: "application/json", "Content-Type": "application/json" },
                body: JSON.stringify({
                    anchorObjectType: anchor.objectType, anchorObjectId: anchor.objectId,
                    anchorName: anchor.anchorName, branch: anchor.branch, expectedRevision: note.revision
                })
            });
        } catch {
            throw new Error("The note deletion outcome could not be confirmed. Reopen the member before retrying.");
        }
        if (response.status !== 204) {
            let payload = null;
            try { payload = await response.json(); } catch {}
            const failure = new Error(response.ok
                ? "The server did not confirm note deletion. Reopen the member before retrying."
                : payload?.error || "The note could not be deleted.");
            failure.status = response.status;
            throw failure;
        }
        return true;
    };

    /**
     * Reads the Add Relationship dialog payload for the current map occurrences.
     * Failure rejects with payload.error when that text is present.
     * @param {object} dialogRequest JSON body for POST /api/me/relationships/dialog/read.
     * @param {AbortSignal} [signal] Abort signal for the dialog read.
     * @returns {Promise<object|null>} The parsed success body.
     * @throws {Error} When the status is not OK. The message is payload.error when that text is present.
     */
    async function readRelationshipDialog(dialogRequest, signal) {
        logUrl("readRelationshipDialog", apiUrl("/api/me/relationships/dialog/read"), "POST");
        const response = await fetch(apiUrl("/api/me/relationships/dialog/read"), {
            method: "POST",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(dialogRequest || {}),
            signal: signal
        });

        const responseText = await response.text();
        let payload = null;

        if (responseText) {
            try {
                payload = JSON.parse(responseText);
            } catch (parseError) {
                payload = null;
            }
        }

        if (!response.ok) {
            const message = payload && payload.error
                ? String(payload.error)
                : "The relationship could not be loaded.";
            const error = new Error(message);
            error.status = response.status;
            throw error;
        }

        return payload;
    }

    async function saveRelationshipDialog(dialogRequest) {
        logUrl("saveRelationshipDialog", apiUrl("/api/me/relationships/dialog"), "PUT");
        const response = await fetch(apiUrl("/api/me/relationships/dialog"), {
            method: "PUT",
            credentials: "same-origin",
            headers: {
                Accept: "application/json",
                "Content-Type": "application/json"
            },
            body: JSON.stringify(dialogRequest || {})
        });

        const responseText = await response.text();
        let payload = null;

        if (responseText) {
            try {
                payload = JSON.parse(responseText);
            } catch (parseError) {
                payload = null;
            }
        }

        if (!response.ok) {
            const message = payload && payload.error
                ? String(payload.error)
                : "The relationship changes could not be saved.";
            const error = new Error(message);
            error.status = response.status;
            throw error;
        }

        return payload;
    }

    /**
     * Creates an account-scoped System, Group, or Place and returns its committed receipt.
     * A failed or unreadable response leaves the caller responsible for preventing a blind retry.
     */
    async function createAnchor(anchorRequest) {
        const endpoint = "/api/me/anchors";
        logUrl("createAnchor", apiUrl(endpoint), "POST");
        const response = await fetch(apiUrl(endpoint), {
            method: "POST",
            credentials: "same-origin",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify(anchorRequest)
        });
        let payload = null;
        try { payload = JSON.parse(await response.text()); } catch (error) { /* No usable receipt. */ }
        if (response.status !== 201) {
            const error = new Error(payload && payload.error ? String(payload.error) : "The anchor could not be created.");
            error.status = response.status;
            throw error;
        }
        return payload;
    }

    async function saveAnchorEdit(request) {
        const endpoint = "/api/me/anchors/edit";
        logUrl("saveAnchorEdit", apiUrl(endpoint), "PUT");
        const response = await fetch(apiUrl(endpoint), {
            method: "PUT",
            credentials: "same-origin",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify(request)
        });
        let payload = null;
        try { payload = JSON.parse(await response.text()); } catch (error) {}
        if (response.status !== 200) {
            const error = new Error(payload?.error || "Anchor save failed.");
            error.status = response.status;
            throw error;
        }
        return payload;
    }

    function readAnchorForEdit(request, signal) {
        return fetchJson("/api/me/anchors/edit/read", {
            method: "POST", headers: { "Content-Type": "application/json" },
            body: JSON.stringify(request), signal: signal
        });
    }
    client.saveAnchorEdit = saveAnchorEdit;
    client.readAnchorForEdit = readAnchorForEdit;
    client.createAnchor = createAnchor;
    client.fetchJson = fetchJson;
    client.readRelationshipDialog = readRelationshipDialog;
    client.saveRelationshipDialog = saveRelationshipDialog;
    client.getCurrentSystemId = getCurrentSystemId;
    client.setCurrentSystemId = setCurrentSystemId;
    client.readMembers = readMembers;
    client.readAnchorMemberProfiles = readAnchorMemberProfiles;
    client.readWorkspaceMemberDetails = readWorkspaceMemberDetails;
    client.readWorkspaceMemberAvatars = readWorkspaceMemberAvatars;
    client.createAnchorMember = createAnchorMember;
    async function deleteAnchorMember(memberId, request) {
        if (!memberId) throw new Error("Member ID is required for deletion.");
        const endpoint = "/api/me/anchor-members/" + encodeURIComponent(memberId);
        logUrl("deleteAnchorMember", apiUrl(endpoint), "DELETE");
        let response;
        try {
            response = await fetch(apiUrl(endpoint), {
                method: "DELETE", credentials: "same-origin",
                headers: { Accept: "application/json", "Content-Type": "application/json" },
                body: JSON.stringify(request)
            });
        } catch (error) {
            throw new Error("The deletion outcome could not be confirmed. Reload before retrying.");
        }
        if (response.status !== 204) {
            let payload = null;
            try { payload = JSON.parse(await response.text()); } catch (error) {}
            const failure = new Error(payload?.error || "The member could not be deleted.");
            failure.status = response.status;
            throw failure;
        }
        return true;
    }

    async function setMemberArchive(memberId, request) {
        if (!memberId || !request || typeof request.isArchived !== "boolean") {
            throw new Error("Member ID and archive state are required.");
        }
        const endpoint = "/api/me/anchor-members/" + encodeURIComponent(memberId) + "/archive";
        logUrl("setMemberArchive", apiUrl(endpoint), "PUT");
        const response = await fetch(apiUrl(endpoint), {
            method: "PUT", credentials: "same-origin",
            headers: { Accept: "application/json", "Content-Type": "application/json" },
            body: JSON.stringify(request)
        });
        let payload = null;
        try { payload = JSON.parse(await response.text()); } catch (error) {}
        if (response.status !== 200) {
            throw new Error(payload?.error || "The member archive state could not be saved.");
        }
        if (String(payload?.memberId || "").toLowerCase() !== String(memberId).toLowerCase()
            || payload?.isArchived !== request.isArchived) {
            throw new Error("The archive outcome could not be confirmed. Reload the map.");
        }
        return payload.isArchived;
    }

    client.setMemberArchive = setMemberArchive;
    client.deleteAnchorMember = deleteAnchorMember;
    client.saveAnchorMemberProfile = saveAnchorMemberProfile;
    client.saveMemberFronting = saveMemberFronting;
    client.editMember = editMember;

    return client;
})();
