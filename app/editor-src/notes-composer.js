import { Editor, generateHTML } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import { Markdown } from '@tiptap/markdown';

/** In-place Notes composer. The host supplies persistence; this module owns the view and draft. */
export function createNotesComposer(container, options = {}) {
    let notes = (options.notes || []).map(note => structuredClone(note));
    let selected = notes.length ? 0 : -1;
    let composing = false;
    let creating = false;
    let attempted = false;
    let saving = false;
    let expanded = false;
    let baseline = null;
    let linkSelection = null;
    let editor = null;
    let destroyed = false;
    let externallyBusy = false;
    let loading = false;
    let loadError = null;
    let editable = options.editable !== false;
    const changed = options.onChange || (() => {});
    const node = (tag, className, text) => {
        const el = document.createElement(tag);
        if (className) el.className = className;
        if (text) el.textContent = text;
        return el;
    };
    const button = (text, className, label) => {
        const el = node('button', className, text);
        el.type = 'button';
        if (label) el.setAttribute('aria-label', label);
        return el;
    };
    const root = node('section', 'notes-component');
    root.setAttribute('aria-label', 'Member notes');
    const sidebar = node('div', 'notes-sidebar');
    const add = button('Add Note', 'notes-command notes-add');
    const list = node('select', 'notes-list');
    list.size = 9;
    list.setAttribute('aria-label', 'Saved note titles');
    sidebar.append(add, list);
    const panel = node('div', 'notes-panel');
    const composerFrame = node('div', 'notes-editor-frame');
    composerFrame.setAttribute('role', 'group');
    composerFrame.setAttribute('aria-label', 'Note draft');
    const loadStatus = node('div', 'notes-load-status');
    loadStatus.setAttribute('role', 'status');
    const retryLoad = button('Try again', 'notes-command');
    retryLoad.addEventListener('click', () => options.retryLoad?.());
    const toolbar = node('div', 'notes-toolbar');
    toolbar.setAttribute('role', 'toolbar');
    toolbar.setAttribute('aria-label', 'Note formatting');
    const headingSelect = node('select', 'notes-heading-select');
    headingSelect.setAttribute('aria-label', 'Paragraph style');
    headingSelect.title = 'Paragraph style';
    for (let level = 0; level <= 6; level++) {
        const option = node('option', '', level ? 'Heading ' + level : 'Normal text');
        option.value = String(level);
        headingSelect.append(option);
    }
    headingSelect.addEventListener('change', () => {
        if (!composing || saving) return;
        const level = Number(headingSelect.value);
        if (level) editor.chain().focus().setHeading({ level }).run();
        else editor.chain().focus().setParagraph().run();
    });
    const commands = [
        ['bold', 'B', 'Bold', e => e.chain().focus().toggleBold().run()],
        ['italic', 'I', 'Italic', e => e.chain().focus().toggleItalic().run()],
        ['bulletList', '• List', 'Bulleted list', e => e.chain().focus().toggleBulletList().run()],
        ['orderedList', '1. List', 'Numbered list', e => e.chain().focus().toggleOrderedList().run()],
        ['link', 'Link', 'Insert or change link', () => showLink()],
        ['undo', 'Undo', 'Undo', e => e.chain().focus().undo().run()],
        ['redo', 'Redo', 'Redo', e => e.chain().focus().redo().run()]
    ];
    const iconPaths = {
        bulletList: '<circle cx="4" cy="6" r="1"/><circle cx="4" cy="12" r="1"/><circle cx="4" cy="18" r="1"/><path d="M9 6h12M9 12h12M9 18h12"/>',
        orderedList: '<path d="M10 6h11M10 12h11M10 18h11"/><g fill="currentColor" stroke="none" font-family="Arial, sans-serif" font-size="8"><text x="2" y="8">1</text><text x="2" y="15">2</text><text x="2" y="22">3</text></g>',
        link: '<path d="m10 13 4-4M8 15l-2 2a4 4 0 0 1-5-5l5-5a4 4 0 0 1 6 0M16 9l2-2a4 4 0 0 1 5 5l-5 5a4 4 0 0 1-6 0" transform="translate(1 0) scale(.92)"/>',
        undo: '<path d="M3 7v6h6M21 17a9 9 0 0 0-15.5-6.5L3 13"/>',
        redo: '<path d="M21 7v6h-6M3 17a9 9 0 0 1 15.5-6.5L21 13"/>'
    };
    const tools = new Map();
    commands.forEach(([name, text, label, run]) => {
        const el = button(text, 'notes-tool', label);
        el.title = label;
        if (iconPaths[name]) {
            el.classList.add('notes-tool-icon');
            const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
            svg.setAttribute('viewBox', '0 0 24 24');
            svg.setAttribute('fill', 'none');
            svg.setAttribute('stroke', 'currentColor');
            svg.setAttribute('stroke-width', '1.7');
            svg.setAttribute('stroke-linecap', 'round');
            svg.setAttribute('stroke-linejoin', 'round');
            svg.setAttribute('aria-hidden', 'true');
            svg.setAttribute('focusable', 'false');
            svg.innerHTML = iconPaths[name];
            el.replaceChildren(svg);
        }
        el.dataset.command = name;
        el.addEventListener('mousedown', event => event.preventDefault());
        el.addEventListener('click', () => { if (composing && !saving) run(editor); });
        if (name === 'bulletList') toolbar.append(headingSelect);
        toolbar.append(el);
        tools.set(name, el);
    });
    const linkRow = node('div', 'notes-link-row');
    linkRow.hidden = true;
    const linkLabel = node('label', '', 'Link address');
    const linkInput = node('input', 'notes-link-input');
    linkInput.type = 'url';
    linkInput.placeholder = 'https://';
    linkLabel.append(linkInput);
    const linkApply = button('Apply', 'notes-command');
    const linkCancel = button('Cancel link', 'notes-command');
    const linkError = node('span', 'field-error');
    linkError.setAttribute('role', 'alert');
    linkRow.append(linkLabel, linkApply, linkCancel, linkError);
    const titleArea = node('div', 'notes-title-area');
    const titleRead = node('div', 'notes-title-read');
    const titleLabel = node('div', 'notes-field-label', 'Title');
    const titleValue = node('div', 'notes-title-value');
    const titleChange = button('Change', 'notes-command');
    const deleteButton = button('Delete', 'notes-delete-button', 'Delete selected note');
    titleRead.append(titleLabel, titleValue, titleChange, deleteButton);
    const deleteDialog = node('dialog', 'notes-delete-dialog');
    deleteDialog.setAttribute('aria-label', 'Delete note');
    const deleteHeading = node('h2', '', 'Delete note');
    const deleteQuestion = node('p', '');
    const deleteActions = node('div', 'notes-delete-actions');
    const deleteCancel = button('Cancel', 'notes-delete-cancel');
    deleteCancel.autofocus = true;
    const deleteConfirm = button('Delete', 'notes-delete-button notes-delete-confirm');
    deleteActions.append(deleteCancel, deleteConfirm);
    deleteDialog.append(deleteHeading, deleteQuestion, deleteActions);
    let pendingDelete = null;
    const titleInput = node('input', 'notes-title-input');
    titleInput.type = 'text';
    titleInput.maxLength = 510;
    titleInput.placeholder = 'Add a title';
    titleInput.setAttribute('aria-label', 'Note title');
    titleInput.setAttribute('aria-required', 'true');
    const titleError = node('div', 'field-error');
    titleArea.append(titleRead);
    const bodyHeading = node('div', 'notes-body-heading');
    bodyHeading.append(node('span', 'notes-field-label', 'Note'));
    const pencil = button('✏️', 'notes-command notes-pencil', 'Edit note');
    bodyHeading.append(pencil);
    const editorHost = node('div', 'notes-editor-host');
    const reading = node('div', 'notes-reading');
    const readingBody = node('div', 'notes-reading-body notes-document');
    reading.tabIndex = 0;
    reading.setAttribute('role', 'region');
    reading.setAttribute('aria-label', 'Note contents');
    reading.append(readingBody);
    const bodyError = node('div', 'field-error');
    const more = button('More', 'notes-command notes-more');
    more.hidden = true;
    more.setAttribute('aria-expanded', 'false');
    const empty = node('div', 'notes-empty', 'Select a note or choose Add Note.');
    composerFrame.append(toolbar, linkRow, titleInput, titleError, editorHost, bodyError);
    panel.append(loadStatus, retryLoad, composerFrame, titleArea, bodyHeading, reading, more, empty);
    const content = node('div', 'notes-columns');
    content.append(sidebar, panel);
    const footer = node('div', 'notes-footer');
    const status = options.footer ? options.footer.status : node('div', 'notes-status');
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const actions = node('div', 'notes-footer-actions');
    const cancel = options.footer ? options.footer.cancel : button('Cancel', 'secondary');
    const save = options.footer ? options.footer.save : button('Save', 'primary');
    if (!options.footer) {
        actions.append(cancel, save);
        footer.append(status, actions);
    }
    root.append(content, deleteDialog);
    if (!options.footer) root.append(footer);
    container.replaceChildren(root);

    function createEditor(content) {
        return new Editor({
        element: editorHost,
        extensions: [StarterKit.configure({ underline: false, link: { openOnClick: false } }), Markdown],
        content: content || '',
        editable: true,
        enableInputRules: false,
        enablePasteRules: false,
        editorProps: {
            attributes: { class: 'notes-rich-editor notes-document', role: 'textbox', 'aria-label': 'Note body', 'aria-multiline': 'true', 'aria-required': 'true', 'data-placeholder': 'Add a note' }
        },
        onUpdate: () => {
            updateTools();
            updatePlaceholder();
            if (attempted) validate(false);
            updateSaveState();
            changed();
        },
        onSelectionUpdate: () => updateTools()
            });
    }

    function updatePlaceholder() {
        if (editor) editor.view.dom.classList.toggle('is-empty', editor.isEmpty);
    }
    function updateTools() {
        headingSelect.disabled = !editable || !composing || !editor || saving || externallyBusy;
        headingSelect.value = String(editor ? editor.getAttributes('heading').level || 0 : 0);
        tools.forEach((el, name) => {
            const isHistory = name === 'undo' || name === 'redo';
            el.disabled = !editable || !composing || !editor || saving || externallyBusy || (isHistory && !editor.can()[name]());
            if (!isHistory) el.setAttribute('aria-pressed', String(editor ? editor.isActive(name) : false));
        });
    }
    function rebuildList() {
        list.replaceChildren();
        if (!notes.length) {
            const option = node('option', '', 'No notes yet');
            option.disabled = true;
            list.append(option);
        } else notes.forEach((note, i) => {
            const option = node('option', '', note.title);
            option.value = String(i);
            list.append(option);
        });
        list.selectedIndex = selected;
    }
    function ownsFooter() { return !options.footer || (composing && options.isActive()); }
    function updateView() {
        const blocked = loading || !!loadError;
        const hasNote = !blocked && selected >= 0 && !!notes[selected];
        loadStatus.hidden = !blocked;
        loadStatus.textContent = loading ? 'Loading notes…' : loadError || '';
        retryLoad.hidden = !loadError || loading;
        root.classList.toggle('is-composing', composing);
        composerFrame.hidden = !composing;
        bodyHeading.hidden = composing || !hasNote;
        reading.hidden = composing || !hasNote;
        empty.hidden = blocked || composing || hasNote;
        titleArea.hidden = composing || !hasNote;
        add.disabled = blocked || composing || saving || externallyBusy || !editable;
        titleChange.disabled = blocked || !editable || saving || externallyBusy;
        deleteButton.disabled = !hasNote || composing || saving || externallyBusy || !editable
            || typeof options.deleteNote !== 'function' || notes[selected]?.persisted !== true
            || !notes[selected]?.id || !/^[0-9a-f]{64}$/i.test(notes[selected]?.revision || '');
        pencil.disabled = blocked || !editable || saving || externallyBusy;
        list.disabled = blocked || composing || saving || externallyBusy || !notes.length;
        if (ownsFooter()) {
            cancel.hidden = !composing;
            save.hidden = false;
            updateSaveState();
        }
        titleInput.disabled = !editable || saving || externallyBusy;
        if (!editable) linkRow.hidden = true;
        if (editor && editor.isEditable !== (editable && !saving && !externallyBusy)) editor.setEditable(editable && !saving && !externallyBusy, false);
        updateTools();
        updatePlaceholder();
        measure();
    }
    function isDirty() { return !!(composing && editor && baseline && (titleInput.value !== baseline.title || JSON.stringify(editor.getJSON()) !== baseline.body)); }
    function updateSaveState() {
        if (!ownsFooter()) return;
        save.disabled = !editable || saving || externallyBusy || !composing || !isDirty();
        save.title = saving ? 'Saving note' : isDirty() ? 'Save note' : 'No note changes to save';
    }
    function clearValidation() {
        attempted = false;
        titleError.textContent = '';
        bodyError.textContent = '';
        titleInput.removeAttribute('aria-invalid');
        if (editor) editor.view.dom.removeAttribute('aria-invalid');
    }
    function validate(focus) {
        const titleMissing = !titleInput.value.trim();
        const bodyMissing = editor.isEmpty || !editor.getText().trim();
        const titleTooLong = titleInput.value.trim().length > 510;
        titleError.textContent = titleMissing ? 'Add a title.' : titleTooLong ? 'The title must be 510 characters or fewer.' : '';
        bodyError.textContent = bodyMissing ? 'Add a note.' : '';
        titleInput.setAttribute('aria-invalid', String(titleMissing || titleTooLong));
        editor.view.dom.setAttribute('aria-invalid', String(bodyMissing));
        if (titleTooLong) {
            status.textContent = titleError.textContent; status.dataset.state = 'error';
            if (focus) titleInput.focus();
            return false;
        }
        if (titleMissing || bodyMissing) {
            status.textContent = 'This note is incomplete. ' + (titleMissing && bodyMissing ? 'Add a title and a note.' : titleMissing ? 'Add a title.' : 'Add a note.');
            status.dataset.state = 'error';
            if (focus) { if (titleMissing) titleInput.focus(); else editor.commands.focus(); }
            return false;
        }
        status.textContent = 'Unsaved changes';
        status.dataset.state = '';
        return true;
    }
    function showReading() {
        composing = false;
        creating = false;
        expanded = false;
        linkRow.hidden = true;
        clearValidation();
        if (editor) { editor.destroy(); editor = null; }
        editorHost.replaceChildren();
        baseline = null;
        const note = notes[selected];
        titleValue.textContent = note ? note.title : '';
        titleValue.title = note ? note.title : '';
        readingBody.innerHTML = note ? generateHTML(note.content, [StarterKit.configure({ underline: false, link: { openOnClick: false } })]) : '';
        panel.scrollTop = 0;
        reading.scrollTop = 0;
        editorHost.scrollTop = 0;
        rebuildList();
        updateView();
    }
    function begin(isNew) {
        if (!editable || composing || saving || externallyBusy || loading || loadError) return;
        creating = isNew;
        composing = true;
        expanded = false;
        clearValidation();
        titleInput.value = isNew ? '' : notes[selected].title;
        editorHost.replaceChildren();
        editor = createEditor(isNew ? '' : notes[selected].content);
        baseline = { title: titleInput.value, body: JSON.stringify(editor.getJSON()) };
        status.textContent = '';
        status.dataset.state = '';
        updateView();
        panel.scrollTop = 0;
        editorHost.scrollTop = 0;
        titleInput.focus({ preventScroll: true });
        changed();
    }
    function measure() {
        reading.classList.toggle('is-expanded', expanded);
        reading.classList.remove('is-overflowing');
        more.hidden = true;
        if (composing || selected < 0 || reading.hidden) return;

        // First measure without reserving the action row. If content is clipped,
        // reserve that row and let the viewport shrink; the command never scrolls.
        if (expanded) {
            more.hidden = false;
        } else {
            const clipped = readingBody.scrollHeight > reading.clientHeight + 1;
            more.hidden = !clipped;
            reading.classList.toggle('is-overflowing', clipped);
        }
        more.textContent = expanded ? 'Less' : 'More';
        more.setAttribute('aria-expanded', String(expanded));
    }
    function showLink() {
        linkSelection = { from: editor.state.selection.from, to: editor.state.selection.to };
        linkInput.value = editor.getAttributes('link').href || '';
        linkError.textContent = '';
        linkRow.hidden = false;
        linkInput.focus();
    }
    linkApply.addEventListener('click', () => {
        const href = linkInput.value.trim();
        let valid = false;
        try { valid = ['https:', 'http:', 'mailto:'].includes(new URL(href).protocol); } catch {}
        if (!valid) { linkError.textContent = 'Enter an http, https or mailto address.'; linkInput.focus(); return; }
        const chain = editor.chain().focus().setTextSelection(linkSelection);
        if (linkSelection.from === linkSelection.to) chain.insertContent({ type: 'text', text: href, marks: [{ type: 'link', attrs: { href } }] }).run();
        else chain.extendMarkRange('link').setLink({ href }).run();
        linkRow.hidden = true;
    });
    linkCancel.addEventListener('click', () => { linkRow.hidden = true; editor.commands.focus(); });
    function deletionAllowed() {
        if (destroyed || deleteButton.disabled) return false;
        if (options.canDelete && !options.canDelete()) {
            status.textContent = 'Save or cancel member changes before deleting a note.';
            status.dataset.state = 'error';
            return false;
        }
        return true;
    }
    deleteButton.addEventListener('click', () => {
        if (deleteDialog.open || !deletionAllowed()) return;
        const note = notes[selected];
        pendingDelete = { id: note.id, revision: note.revision };
        deleteQuestion.textContent = 'Permanently delete "' + note.title + '"?';
        deleteDialog.showModal();
        deleteCancel.focus();
    });
    deleteCancel.addEventListener('click', () => { pendingDelete = null; deleteDialog.close(); });
    deleteDialog.addEventListener('cancel', () => { pendingDelete = null; });
    deleteConfirm.addEventListener('click', async () => {
        if (!deleteDialog.open || !pendingDelete) return;
        const request = pendingDelete;
        pendingDelete = null;
        deleteDialog.close();
        if (!deletionAllowed()) return;
        if (notes[selected]?.id !== request.id || notes[selected]?.revision !== request.revision) {
            status.textContent = 'The selected note changed. Select the note again before deleting.';
            status.dataset.state = 'error';
            return;
        }
        saving = true;
        updateView();
        status.textContent = 'Deleting note…';
        status.dataset.state = '';
        changed();
        try {
            if (await options.deleteNote(request) !== true) throw new Error('The server did not confirm note deletion.');
            if (destroyed) return;
            const index = notes.findIndex(note => note.id === request.id);
            if (index >= 0) notes.splice(index, 1);
            selected = notes.length ? Math.min(Math.max(0, index), notes.length - 1) : -1;
            saving = false;
            showReading();
            status.textContent = 'Note deleted.';
            status.dataset.state = 'success';
            changed();
            if (options.isActive?.() !== false) (notes.length ? list : add).focus();
        } catch (error) {
            if (destroyed) return;
            saving = false;
            status.textContent = error?.message || 'The note could not be deleted.';
            status.dataset.state = 'error';
            updateView();
            changed();
        }
    });
    add.addEventListener('click', () => begin(true));
    titleChange.addEventListener('click', () => begin(false));
    pencil.addEventListener('click', () => { begin(false); editor.commands.focus(); });
    list.addEventListener('change', () => {
        if (composing || saving) return;
        selected = list.selectedIndex;
        status.textContent = '';
        showReading();
    });
    titleInput.addEventListener('input', () => { if (attempted) validate(false); updateSaveState(); changed(); });
    more.addEventListener('click', () => { expanded = !expanded; measure(); reading.scrollTop = 0; });
    function cancelCurrent({ notify = true } = {}) {
        if (saving || externallyBusy) return;
        showReading();
        status.textContent = 'Changes discarded.';
        status.dataset.state = '';
        add.focus();
        if (notify) changed();
    }
    async function saveCurrent() {
        if (!editable || destroyed || saving) return { saved: false, message: 'The note is not available for saving.' };
        if (!composing || !isDirty()) return { saved: true };
        attempted = true;
        if (!validate(true)) return { saved: false, message: status.textContent };
        saving = true;
        linkRow.hidden = true;
        updateView();
        status.textContent = 'Saving…';
        const draft = {
            id: creating ? null : notes[selected].id,
            title: titleInput.value.trim(),
            content: editor.getJSON(),
            markdown: editor.getMarkdown(),
            expectedRevision: creating ? null : notes[selected].revision
        };
        try {
            const persisted = await options.save(structuredClone(draft));
            if (destroyed) return { saved: false, message: 'The member card was closed before saving completed.' };
            if (!persisted || !persisted.id) throw new Error('The note was not saved.');
            if (creating) { notes.push(persisted); selected = notes.length - 1; }
            else notes[selected] = persisted;
            saving = false;
            showReading();
            status.textContent = persisted.persisted === false ? 'Note kept for this session.' : 'Note saved.';
            status.dataset.state = 'success';
            changed();
            return { saved: true, persisted: persisted.persisted !== false };
        } catch (error) {
            saving = false;
            status.textContent = error.message || 'The note could not be saved.';
            status.dataset.state = 'error';
            updateView();
            return { saved: false, message: status.textContent };
        }
    }
    function saveClick(event) {
        if (options.footer && !(composing && options.isActive())) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        saveCurrent();
    }
    function cancelClick(event) {
        if (options.footer && !(composing && options.isActive())) return;
        event.preventDefault();
        event.stopImmediatePropagation();
        cancelCurrent();
    }
    if (!options.footer) {
        save.addEventListener('click', saveClick);
        cancel.addEventListener('click', cancelClick);
    }
    ['input', 'change', 'focusin'].forEach(name => root.addEventListener(name, event => event.stopPropagation()));
    const resize = new ResizeObserver(measure);
    resize.observe(panel);
    resize.observe(readingBody);
    rebuildList();
    showReading();
    return {
        element: root,
        changeControl: composerFrame,
        get editor() { return editor; },
        getSavedNotes: () => structuredClone(notes),
        isComposing: () => composing,
        isDirty,
        isSaving: () => saving || externallyBusy,
        setBusy: value => { externallyBusy = !!value; updateView(); },
        setEditable: value => { editable = value === true; updateView(); },
        setLoadState: state => { if (destroyed) return; loading = !!state.loading; loadError = state.error || null; updateView(); },
        validate: (focus = true) => { attempted = true; return validate(focus); },
        validationMessage: () => status.textContent,
        replaceSaved: incoming => {
            if (composing || saving || destroyed) return false;
            if (JSON.stringify(notes) === JSON.stringify(incoming)) return true;
            const selectedId = notes[selected]?.id;
            notes = structuredClone(incoming);
            selected = Math.max(0, notes.findIndex(note => note.id === selectedId));
            if (!notes.length) selected = -1;
            showReading();
            return true;
        },
        save: saveCurrent,
        cancel: cancelCurrent,
        refresh: () => { if (options.isActive && options.isActive()) { updateView(); measure(); } },
        destroy: () => {
            destroyed = true;
            if (deleteDialog.open) deleteDialog.close();
            save.removeEventListener('click', saveClick);
            cancel.removeEventListener('click', cancelClick);
            resize.disconnect(); if (editor) editor.destroy(); root.remove();
        }
    };
}
