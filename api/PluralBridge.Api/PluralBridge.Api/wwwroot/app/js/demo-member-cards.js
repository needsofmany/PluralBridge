/** Synthetic-data adapter for the existing member-card presentation.
 * No API, storage, or database access. The map owns the synthetic records.
 * The production navigator continues to supply its own persistence callbacks.
 */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.demoMemberCards = (function () {
    "use strict";
    const profiles = {
        mommy: { pronouns: "she/her", description: "Enjoys drawing, exploring and spending time at Central Hub." },
        yes: { pronouns: "she/they", description: "Keeps track of shared plans and enjoys making things." },
        circuit: { pronouns: "they/them", description: "Enjoys puzzles and organizing projects at The Harbor." },
        rainbow: { pronouns: "she/her", description: "Enjoys music, colorful artwork and quiet time at Harmony." }
    };
    function create(objects, onMemberChanged) {
        // Profile values and fronting share the same in-memory record as the map.
        for (const [id, profile] of Object.entries(profiles)) {
            Object.assign(objects[id], profile);
        }
        function getColor(id) { return objects[id].color; }
        function render(host, ids) {
            const makeCard = window.PluralBridge.createMemberAccordion;
            if (typeof makeCard !== "function") throw new Error("Shared member-card component is unavailable.");
            host.replaceChildren();
            ids.forEach(id => {
                const source = objects[id];
                if (!source || source.kind !== "member") return;
                const profile = source;
                // A prefixed synthetic key cannot collide with a real account member.
                // Fresh profile objects keep demo drafts isolated from navigator fixtures.
                const member = {
                    memberId: "demo-navigator-" + id,
                    displayName: source.name,
                    pronouns: profile.pronouns || "",
                    description: profile.description || "",
                    color: getColor(id),
                    avatarObjectUrl: source.avatar,
                    visibilityKnown: true,
                    visibilityInherit: !source.visibility || source.visibility === "inherit",
                    visibilityTypeId: source.visibility && source.visibility !== "inherit" ? Number(source.visibility) : null,
                    permission: source.permission || "inherit",
                    fronting: source.fronting === true,
                    isArchived: false
                };
                const card = makeCard(member, {
                    previewHeader: true,
                    allowProfileEditing: true,
                    // Explicitly provide a local save path so the shared card
                    // can never fall back to its legacy API client.
                    saveProfile: async request => {
                        const has = key => Object.prototype.hasOwnProperty.call(request, key);
                        if (has("color") && !/^#[0-9a-f]{6}$/i.test(request.color || "")) {
                            return { saved: false, status: "Select a valid member color." };
                        }
                        if (has("displayName") && !String(request.displayName || "").trim()) {
                            return { saved: false, status: "Name is required." };
                        }
                        if (has("displayName")) source.name = request.displayName.trim();
                        for (const field of ["pronouns", "description", "color", "permission"]) {
                            if (has(field)) source[field] = request[field];
                        }
                        if (has("visibilityMode")) source.visibility = request.visibilityMode === "explicit"
                            ? String(request.visibilityTypeId) : "inherit";
                        if (has("avatarImageBase64")) source.avatar = request.avatarImageBase64
                            ? "data:" + request.avatarContentType + ";base64," + request.avatarImageBase64 : "";
                        if (has("fronting")) source.fronting = request.fronting === true;
                        if (typeof onMemberChanged === "function") onMemberChanged(id);
                        return { saved: true, persisted: false, status: "Demo profile saved." };
                    },
                    saveFronting: async next => {
                        source.fronting = next === true;
                        return { saved: true, fronting: source.fronting };
                    },
                    // Notes are deliberately deferred to the shared demo data
                    // model; the existing tab remains available for review.
                    saveNote: async () => { throw new Error("Notes editing will be connected in the next demo step."); }
                });
                card.open = false;
                host.appendChild(card);
            });
        }
        return { render, getColor };
    }
    return { create };
})();
