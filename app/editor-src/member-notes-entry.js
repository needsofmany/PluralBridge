import { createNotesComposer } from './notes-composer.js';
import { MarkdownManager } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';

// Account/member cache for accepted Notes. Live cards reload through their API
// adapter before editing; this cache only coordinates mounted copies.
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
        replace(notes) {
            assertCurrent();
            acceptedNotes.set(key, structuredClone(notes));
            return this.read();
        },
        remove(noteId) {
            assertCurrent();
            const records = acceptedNotes.get(key) || [];
            acceptedNotes.set(key, records.filter(item => item.id !== noteId));
            return this.read();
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
const markdown = new MarkdownManager({ extensions: [StarterKit.configure({ underline: false, link: { openOnClick: false } })] });
function fromStoredNote(note) {
    if (!note || typeof note.id !== 'string' || !note.id || typeof note.title !== 'string' || typeof note.revision !== 'string') {
        throw new Error('The server returned an invalid note.');
    }
    const body = note.body == null ? '' : note.body;
    if (typeof body !== 'string') throw new Error('The server returned an invalid note body.');
    const plainParagraph = text => ({ type: 'paragraph', content: text.split(/\r?\n/).flatMap((line, index) => [
        ...(index ? [{ type: 'hardBreak' }] : []), ...(line ? [{ type: 'text', text: line }] : [])
    ]) });
    return { ...note, persisted: true, markdown: body, content: note.supportsMarkdown === true
        ? markdown.parse(body) : { type: 'doc', content: body.split(/\r?\n\r?\n/).map(plainParagraph) } };
}
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.memberNotes = {
    create(notes, options) {
        return createNotesComposer(document.createElement('div'), { ...options, notes });
    },
    session,
    fromStoredNote,
    releaseHeldMemory() { generation++; acceptedNotes.clear(); }
};
