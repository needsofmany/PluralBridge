import { createNotesComposer } from './notes-composer.js';

// Accepted Notes stay in this page session, scoped to the navigator account and
// member. A navigation remount reads this cache; reload still clears it.
const acceptedNotes = new Map();
let generation = 0;
function accountId() {
    return String(window.PluralBridge?.navigator?.getAccountId?.() || '').toLowerCase();
}
function session(memberId) {
    const account = accountId();
    const member = String(memberId || '').toLowerCase();
    const key = account + ':' + member;
    const openedIn = generation;
    function assertCurrent() {
        if (!member) throw new Error('This member has no member ID, so its note cannot be kept.');
        if (openedIn !== generation || accountId() !== account) {
            throw new Error('The signed-in account changed. The note was not accepted.');
        }
    }
    return {
        read() {
            if (!member || openedIn !== generation || accountId() !== account) return [];
            return structuredClone(acceptedNotes.get(key) || []);
        },
        accept(note) {
            assertCurrent();
            const records = structuredClone(acceptedNotes.get(key) || []);
            const index = records.findIndex(item => item.id === note.id);
            if (index < 0) records.push(structuredClone(note));
            else records[index] = structuredClone(note);
            acceptedNotes.set(key, records);
            return structuredClone(note);
        }
    };
}
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.memberNotes = {
    create(notes, options) {
        return createNotesComposer(document.createElement('div'), { ...options, notes });
    },
    session,
    releaseHeldMemory() { generation++; acceptedNotes.clear(); }
};
