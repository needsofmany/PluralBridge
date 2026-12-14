import { createNotesComposer } from './notes-composer.js';
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.memberNotes = {
    create(notes, options) {
        const container = document.createElement('div');
        return createNotesComposer(container, { ...options, notes });
    }
};
