(function () {
    'use strict';

    const guide = document.querySelector('.recovery-guide');
    if (!guide) return;

    // Preserve the existing section links, including links to collapsed steps.
    function revealFragment() {
        if (!location.hash) return;
        let id;
        try { id = decodeURIComponent(location.hash.slice(1)); }
        catch (_) { return; }
        const target = document.getElementById(id);
        if (target && guide.contains(target)) {
            const step = target.closest('details.guide-step');
            if (step) {
                step.open = true;
                target.scrollIntoView({ block: 'start' });
            }
        }
    }
    window.addEventListener('hashchange', revealFragment);
    revealFragment();

    // Generate copy controls only for executable commands, not sample output.
    guide.querySelectorAll('pre > code.language-cmd').forEach(function (code) {
        const pre = code.parentElement;
        const command = code.textContent;
        const wrapper = document.createElement('div');
        wrapper.className = 'guide-command';
        const toolbar = document.createElement('div');
        toolbar.className = 'guide-command-toolbar';
        const status = document.createElement('span');
        status.className = 'guide-copy-status';
        status.setAttribute('role', 'status');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'button guide-copy-button';
        button.textContent = 'Copy command';
        button.addEventListener('click', async function () {
            try {
                if (!navigator.clipboard || !navigator.clipboard.writeText) throw new Error('Clipboard unavailable');
                await navigator.clipboard.writeText(command);
                status.textContent = 'Copied';
            } catch (_) {
                const selection = window.getSelection();
                if (!selection) { status.textContent = 'Select and copy the command manually.'; return; }
                const range = document.createRange();
                range.selectNodeContents(code);
                selection.removeAllRanges();
                selection.addRange(range);
                status.textContent = 'Command selected. Press Ctrl+C to copy.';
            }
        });
        toolbar.append(status, button);
        pre.before(wrapper);
        wrapper.append(toolbar, pre);
    });
})();
