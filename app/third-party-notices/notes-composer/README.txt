The locally bundled Tiptap editor replaces EasyMDE. All runtime code is in
app/src/js/member-notes.js; the authored source and locked build dependencies
are in app/editor-src. To regenerate: cd app/editor-src, npm ci, npm run build.
The deployment ZIP contains the prebuilt bundle; no npm setup is required.

Current scope: approved in-place composer, visual formatting, heading selector,
icons, incomplete-note validation, shared Save/Cancel and command hover cleanup.
Notes accepted by Save are held in this mounted card only. Database loading and
persistence, and Notes integration with the navigation leave guard, remain
separate steps. Member descriptions and existing profile save requests remain
plain text and unchanged. No database commands are included or executed.
