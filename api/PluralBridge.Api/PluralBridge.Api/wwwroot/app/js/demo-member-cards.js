/** Synthetic-data adapter for the existing member-card presentation.
 * No API, storage, or database access. Step 1: card presentation and local drafts.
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
    function create(objects, onColorChanged) {
        const fronting = new Set();
        // One saved color per synthetic member for the life of this navigator,
        // shared by the card, tree aliases and graph nodes.
        const colors = new Map();
        function getColor(id) {
            return colors.has(id) ? colors.get(id) : objects[id].color;
        }
        function saveColor(id, color) {
            if (typeof color !== "string" || !/^#[0-9a-f]{6}$/i.test(color)) return false;
            if (getColor(id).toLowerCase() === color.toLowerCase()) return true;
            colors.set(id, color);
            if (typeof onColorChanged === "function") onColorChanged(id);
            return true;
        }
        function render(host, ids) {
            const makeCard = window.PluralBridge.createMemberAccordion;
            if (typeof makeCard !== "function") throw new Error("Shared member-card component is unavailable.");
            host.replaceChildren();
            ids.forEach(id => {
                const source = objects[id];
                if (!source || source.kind !== "member") return;
                const profile = profiles[id] || {};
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
                    visibilityInherit: true,
                    visibilityTypeId: null,
                    permission: "inherit",
                    fronting: fronting.has(id),
                    isArchived: false
                };
                const card = makeCard(member, {
                    previewHeader: true,
                    allowProfileEditing: true,
                    // Explicitly provide a local save path so the shared card
                    // can never fall back to its legacy API client.
                    saveProfile: async request => {
                        const includesColor = Object.prototype.hasOwnProperty.call(request, "color");
                        if (includesColor && !saveColor(id, request.color)) {
                            return { saved: false, status: "Select a valid member color." };
                        }
                        return {
                            saved: true, persisted: false,
                            status: includesColor ? "Demo color saved." : "Preview saved in this card."
                        };
                    },
                    saveFronting: async next => {
                        if (next === true) fronting.add(id); else fronting.delete(id);
                        return { saved: true, fronting: next === true };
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
