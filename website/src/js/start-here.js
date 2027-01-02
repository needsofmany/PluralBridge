/* Start Here screenshot viewer. Native details elements handle accordion expansion. */
(function () {
    const dialog = document.getElementById("start-lightbox");
    if (!dialog || typeof dialog.showModal !== "function") return;
    const image = dialog.querySelector("img");
    const close = dialog.querySelector(".start-lightbox-close");
    let activeTrigger = null;
    document.querySelectorAll(".start-shot-trigger").forEach(trigger => {
        trigger.addEventListener("click", event => {
            if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            activeTrigger = trigger;
            const shot = trigger.querySelector("img");
            image.src = trigger.href;
            image.alt = shot.alt;
            dialog.showModal();
            close.focus();
        });
    });
    close.addEventListener("click", () => dialog.close());
    dialog.addEventListener("click", event => {
        if (event.target === dialog) {
            const bounds = dialog.getBoundingClientRect();
            if (event.clientX < bounds.left || event.clientX > bounds.right ||
                event.clientY < bounds.top || event.clientY > bounds.bottom) dialog.close();
        }
    });
    dialog.addEventListener("close", () => {
        image.removeAttribute("src");
        image.alt = "";
        if (activeTrigger) activeTrigger.focus();
        activeTrigger = null;
    });
})();
