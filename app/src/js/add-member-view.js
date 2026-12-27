// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
(function () {
  "use strict";

  const scriptUrl = document.currentScript.src;
  const paths = {
    chevron: '<path d="m7 4 5 5-5 5"/>',
    system: '<rect x="7" y="1" width="4" height="4"/><rect x="1" y="12" width="4" height="4"/><rect x="7" y="12" width="4" height="4"/><rect x="13" y="12" width="4" height="4"/><path d="M9 5v4M3 12V9h12v3M9 9v3"/>',
    group: '<circle cx="7" cy="5" r="3"/><path d="M1 16v-3c0-4 12-4 12 0v3M13 2a3 3 0 0 1 0 6M15 10c2 0 2 3 2 6"/>',
    place: '<path d="m2 8 7-6 7 6v8H2zM7 16V9h4v7"/>',
    member: '<circle cx="9" cy="5" r="3"/><path d="M3 17v-3a6 6 0 0 1 12 0v3"/>',
    pencil: '<path d="m3 12 8-8 3 3-8 8-4 1zM10 5l3 3M12 3l1-1a1 1 0 0 1 1 0l2 2a1 1 0 0 1 0 1l-1 1"/>'
  };
  const icon = name => '<svg viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + paths[name] + '</svg>';
  const defaultChoices = {
    visibility: [
      { value: "inherit", label: "Inherit" },
      { value: "1", label: "Only you" },
      { value: "2", label: "Trusted friends" },
      { value: "3", label: "All friends" },
      { value: "4", label: "Selected people", disabled: true }
    ],
    permission: [
      { value: "inherit", label: "Inherit" },
      { value: "viewer", label: "Viewer" },
      { value: "editor", label: "Editor" },
      { value: "manager", label: "Manager" },
      { value: "owner", label: "Owner" }
    ]
  };

  /** Creates an isolated view. Application data and submission are supplied by the caller. */
  async function open(options = {}) {
    if (options.signal && options.signal.aborted) return null;
    const initial = options.value || {};
    const draft = {
      name: initial.name || "", pronouns: initial.pronouns || "",
      description: initial.description || "", color: initial.color || "#76236f",
      visibility: initial.visibility || "inherit", permission: initial.permission || "inherit",
      destinationId: initial.destinationId || null, avatarUrl: initial.avatarUrl || ""
    };
    const rows = options.destinations || [];
    const choices = options.choices || defaultChoices;
    const expanded = new Set(options.expandedIds || []);
    const byId = new Map(rows.map(row => [row.id, row]));
    const children = parent => rows.filter(row => (byId.has(row.parentId) ? row.parentId : null) === parent);
    const parents = rows.filter(row => children(row.id).length > 0);
    const allDestinationsExpanded = () => parents.length > 0 && parents.every(row => expanded.has(row.id));
    const urls = new Set();
    const abort = new AbortController();
    const host = document.createElement("div");
    host.dataset.addMemberView = "";
    host.dataset.theme = options.theme === "dark" ? "dark" : "light";
    const root = host.attachShadow({ mode: "open" });
    const style = document.createElement("link");
    style.rel = "stylesheet";
    style.href = options.stylesheetUrl || new URL("../css/add-member-view.css?v=tree-expansion-1", scriptUrl).href;
    const loaded = new Promise((resolve, reject) => {
      style.addEventListener("load", resolve, { once: true });
      style.addEventListener("error", () => reject(new Error("Add Member stylesheet could not be loaded.")), { once: true });
    });
    root.append(style);
    const dialog = document.createElement("dialog");
    dialog.className = "dialog";
    dialog.setAttribute("aria-labelledby", "add-member-title");
    dialog.innerHTML = `
      <header class="heading"><h1 id="add-member-title">Add Member</h1><button type="button" class="close" aria-label="Close">×</button></header>
      <div class="body">
        <div class="upper">
          <section class="destination" aria-label="Destination">
            <div class="destination-heading"><span>Add member to:</span><button type="button" class="expand-all" aria-label="Expand all destinations" aria-expanded="false">${icon("chevron")}</button></div>
            <div class="tree" role="tree" aria-label="Add member to"></div>
          </section>
          <section class="details" aria-label="Member policies and image">
            <div class="policy-grid">
              <div class="policy-field">
                <button type="button" class="policy" data-policy="visibility" aria-haspopup="listbox" aria-expanded="false"><span class="policy-heading">Visible to: ${icon("chevron")}</span><span class="policy-note">Who can see you.</span><span class="policy-value"></span></button>
                <p class="inheritance" data-hint="visibility"></p>
              </div>
              <div class="policy-field">
                <button type="button" class="policy" data-policy="permission" aria-haspopup="listbox" aria-expanded="false"><span class="policy-heading">Permissions: ${icon("chevron")}</span><span class="policy-note">What are you allowed to do.</span><span class="policy-value"></span></button>
                <p class="inheritance" data-hint="permission"></p>
              </div>
            </div>
            <div class="media">
              <div class="color-field"><span class="label">Member Color:</span><p class="help">Used to identify this member throughout the app</p><button type="button" class="swatch" aria-label="Change member color"></button><button type="button" class="link color-change">Change color</button><input class="native-picker color-input" type="color" aria-label="Member color" tabindex="-1"></div>
              <div class="avatar-field"><div class="avatar"></div><button type="button" class="link avatar-change" aria-haspopup="menu" aria-expanded="false">Change image</button><input class="native-picker avatar-input" type="file" accept="image/*" aria-label="Choose member image" tabindex="-1"></div>
            </div>
          </section>
        </div>
        <div class="lower"><div class="identity"></div><section class="description" aria-label="Description"></section></div>
      </div>
      <footer class="footer"><button type="button" class="action save">Save</button><button type="button" class="action cancel">Cancel</button><p class="status" role="status" aria-live="polite"></p></footer>
      <div class="popup" hidden></div>`;
    root.append(dialog);
    document.body.append(host);
    const find = selector => root.querySelector(selector);
    function ensureCurrent() {
      if (destroyed) return false;
      if (options.isCurrent && !options.isCurrent()) { destroy(); return false; }
      return true;
    }
    const listen = (node, name, callback) => node.addEventListener(name, event => {
      if (ensureCurrent()) callback(event);
    }, { signal: abort.signal });
    const fields = new Map();
    let activeField = null;
    let popupOwner = null;
    let moreOpen = false;
    let measureFrame = 0;
    let destroyed = false;
    let submitting = false;
    let themeObserver = null;
    const popup = find(".popup");
    const body = find(".body");
    const status = find(".status");

    function announce(message, error = false) {
      status.textContent = message;
      status.classList.toggle("error", error);
    }
    function getDestination() {
      return rows.find(row => row.id === draft.destinationId) || null;
    }
    function paintPolicies() {
      for (const kind of ["visibility", "permission"]) {
        const selected = choices[kind].find(choice => choice.value === draft[kind]);
        find(`[data-policy="${kind}"] .policy-value`).textContent = selected ? selected.label : "Inherit";
        const hint = find(`[data-hint="${kind}"]`);
        const destination = getDestination();
        hint.textContent = destination ? "Inherited from " + destination.name : "Select a destination";
        hint.classList.toggle("quiet", draft[kind] !== "inherit");
        hint.setAttribute("aria-hidden", String(draft[kind] !== "inherit"));
      }
    }
    let visibilityRequestVersion = 0;
    function closePopup(returnFocus = false) {
      visibilityRequestVersion++;
      popup.hidden = true;
      popup.replaceChildren();
      const owner = popupOwner;
      popupOwner = null;
      if (owner) owner.setAttribute("aria-expanded", "false");
      if (returnFocus && owner) owner.focus();
    }
    function openPopup(owner, entries, role, selected) {
      if (popupOwner === owner) { closePopup(); return; }
      closePopup();
      popupOwner = owner;
      owner.setAttribute("aria-expanded", "true");
      popup.setAttribute("role", role);
      popup.setAttribute("aria-label", owner.getAttribute("aria-label") || owner.textContent.trim());
      for (const entry of entries) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "option";
        button.textContent = entry.label;
        button.disabled = !!entry.disabled;
        button.setAttribute("role", role === "listbox" ? "option" : "menuitem");
        if (role === "listbox") button.setAttribute("aria-selected", String(entry.value === selected));
        listen(button, "click", () => { entry.select(); closePopup(true); });
        popup.append(button);
      }
      popup.hidden = false;
      const rect = owner.getBoundingClientRect();
      const width = Math.min(190, document.documentElement.clientWidth - 16);
      popup.style.width = width + "px";
      const height = popup.getBoundingClientRect().height;
      const viewportHeight = document.documentElement.clientHeight;
      const below = rect.bottom + 4;
      popup.style.left = Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - width - 8)) + "px";
      popup.style.top = Math.max(8, Math.min(below + height <= viewportHeight - 8 ? below : rect.top - height - 4, viewportHeight - height - 8)) + "px";
      const first = popup.querySelector('[aria-selected="true"]:enabled') || popup.querySelector("button:enabled");
      if (first) first.focus();
    }
    function paintTree() {
      const tree = find(".tree");
      const scroll = tree.scrollTop;
      tree.replaceChildren();
      const visited = new Set();
      function append(parent, depth) {
        for (const row of children(parent)) {
          if (visited.has(row.id)) continue;
          visited.add(row.id);
          const descendants = children(row.id);
          const wrapper = document.createElement("div");
          wrapper.className = "tree-row";
          wrapper.style.setProperty("--depth", depth);
          const branch = document.createElement(descendants.length ? "button" : "span");
          branch.className = "branch";
          if (descendants.length) {
            branch.type = "button";
            branch.innerHTML = icon("chevron");
            branch.setAttribute("aria-label", (expanded.has(row.id) ? "Collapse " : "Expand ") + row.name);
            branch.setAttribute("aria-expanded", String(expanded.has(row.id)));
            listen(branch, "click", () => {
              if (expanded.has(row.id)) expanded.delete(row.id); else expanded.add(row.id);
              paintTree();
              const next = Array.from(tree.querySelectorAll(".branch[aria-expanded]")).find(button => button.parentElement.querySelector(".anchor").dataset.id === row.id);
              if (next) next.focus();
            });
          }
          const button = document.createElement("button");
          button.type = "button";
          button.className = "anchor";
          button.dataset.id = row.id;
          button.setAttribute("role", "treeitem");
          button.setAttribute("aria-level", String(depth + 1));
          button.setAttribute("aria-selected", String(row.id === draft.destinationId));
          button.disabled = row.selectable === false;
          if (descendants.length) button.setAttribute("aria-expanded", String(expanded.has(row.id)));
          button.innerHTML = (row.header ? "" : icon(paths[row.type] ? row.type : "system")) + "<span></span>";
          const type = row.type ? row.type[0].toUpperCase() + row.type.slice(1) + ": " : "";
          button.querySelector("span").textContent = row.label || type + row.name;
          button.title = row.label || type + row.name;
          listen(button, "click", () => {
            closePopup();
            draft.destinationId = row.id;
            paintTree(); paintPolicies();
            const replacement = Array.from(tree.querySelectorAll(".anchor")).find(item => item.dataset.id === row.id);
            if (replacement) replacement.focus();
          });
          wrapper.append(branch, button);
          tree.append(wrapper);
          if (expanded.has(row.id)) append(row.id, depth + 1);
        }
      }
      append(null, 0);
      tree.scrollTop = scroll;
      find(".save").disabled = submitting || !getDestination() || getDestination().selectable === false;
      const all = allDestinationsExpanded();
      const expandAll = find(".expand-all");
      expandAll.setAttribute("aria-expanded", String(all));
      expandAll.setAttribute("aria-label", all ? "Collapse all destinations" : "Expand all destinations");
    }
    function measureDescription() {
      if (measureFrame) cancelAnimationFrame(measureFrame);
      measureFrame = requestAnimationFrame(() => {
        measureFrame = 0;
        const field = fields.get("description");
        if (destroyed || field.editing) return;
        field.value.classList.toggle("expanded", moreOpen);
        field.value.classList.remove("faded");
        const overflowing = field.value.scrollHeight > field.value.clientHeight + 1;
        field.more.hidden = !moreOpen && !overflowing;
        field.more.textContent = moreOpen ? "Less" : "More";
        field.more.setAttribute("aria-expanded", String(moreOpen));
        field.value.classList.toggle("faded", !moreOpen && overflowing);
      });
    }
    function renderField(field) {
      field.reading.hidden = field.editing;
      field.editor.hidden = !field.editing;
      field.value.textContent = draft[field.key] || field.prompt;
      field.value.classList.toggle("empty", !draft[field.key]);
      field.edit.setAttribute("aria-expanded", String(field.editing));
      if (field.key === "description") measureDescription();
    }
    function finishEditing() {
      if (!activeField) return;
      draft[activeField.key] = activeField.editor.value;
      activeField.editing = false;
      const previous = activeField;
      activeField = null;
      renderField(previous);
    }
    function startEditing(field) {
      finishEditing();
      activeField = field;
      field.editing = true;
      field.editor.value = draft[field.key];
      renderField(field);
      field.editor.focus();
    }
    function createField(key, label, prompt, parent, long = false) {
      const wrapper = document.createElement("div");
      wrapper.className = "field";
      wrapper.dataset.field = key;
      const heading = document.createElement("div");
      heading.className = long ? "description-heading" : "field-heading";
      const caption = document.createElement("label");
      caption.className = "label";
      caption.textContent = label + ":";
      caption.htmlFor = "new-member-" + key;
      const edit = document.createElement("button");
      edit.type = "button";
      edit.className = long ? "pencil" : "link";
      edit.setAttribute("aria-label", "Change " + label.toLowerCase());
      edit.setAttribute("aria-controls", caption.htmlFor);
      if (long) edit.innerHTML = icon("pencil"); else edit.textContent = "Change " + label.toLowerCase();
      heading.append(caption);
      if (long) heading.append(edit);
      const surface = document.createElement("div");
      surface.className = long ? "description-surface" : "short-surface";
      const reading = document.createElement("div");
      reading.className = "reading";
      const value = document.createElement("p");
      value.className = long ? "value description-value" : "value";
      value.id = caption.htmlFor + "-reading";
      const editor = document.createElement(long ? "textarea" : "input");
      editor.className = "editor";
      editor.id = caption.htmlFor;
      editor.placeholder = prompt;
      editor.hidden = true;
      if (!long) editor.type = "text";
      const field = { key, prompt, edit, editor, reading, value, editing: false };
      reading.append(value);
      if (long) {
        const more = document.createElement("button");
        more.type = "button";
        more.className = "link description-more";
        more.textContent = "More";
        more.hidden = true;
        more.setAttribute("aria-controls", value.id);
        field.more = more;
        reading.append(more);
        listen(more, "click", () => { moreOpen = !moreOpen; measureDescription(); });
      } else reading.append(edit);
      surface.append(reading, editor);
      wrapper.append(heading, surface);
      parent.append(wrapper);
      fields.set(key, field);
      listen(edit, "click", () => startEditing(field));
      listen(editor, "input", () => { draft[key] = editor.value; });
      listen(editor, "blur", () => { if (activeField === field) finishEditing(); });
      listen(editor, "keydown", event => {
        if (event.key === "Escape" || (!long && event.key === "Enter")) {
          event.preventDefault(); event.stopPropagation(); finishEditing(); edit.focus();
        }
      });
      renderField(field);
    }
    function paintAvatar() {
      const frame = find(".avatar");
      frame.replaceChildren();
      if (draft.avatarUrl) {
        const image = document.createElement("img");
        image.alt = "Member image";
        image.src = draft.avatarUrl;
        frame.append(image);
      } else {
        const empty = document.createElement("span");
        empty.className = "avatar-empty";
        empty.textContent = "No image selected";
        frame.append(empty);
      }
    }
    function releaseAvatar(url) {
      if (urls.delete(url) && !(options.isAvatarCommitted && options.isAvatarCommitted(url))) {
        URL.revokeObjectURL(url);
      }
    }
    function destroy(notify = true) {
      if (destroyed) return;
      destroyed = true;
      abort.abort();
      if (measureFrame) cancelAnimationFrame(measureFrame);
      if (themeObserver) themeObserver.disconnect();
      if (options.signal) options.signal.removeEventListener("abort", externalAbort);
      if (dialog.open) dialog.close();
      for (const url of Array.from(urls)) releaseAvatar(url);
      host.remove();
      if (notify && options.onClose) options.onClose();
    }

    function externalAbort() { destroy(false); }
    if (options.signal) options.signal.addEventListener("abort", externalAbort, { once: true });

    createField("name", "Name", "Enter name", find(".identity"));
    createField("pronouns", "Pronouns", "Enter pronouns", find(".identity"));
    createField("description", "Description", "Enter description", find(".description"), true);
    for (const kind of ["visibility", "permission"]) {
      const button = find(`[data-policy="${kind}"]`);
      const entries = items => items.map(choice => ({
        ...choice, select() { draft[kind] = choice.value; paintPolicies(); }
      }));
      listen(button, "click", () => {
        const live = kind === "visibility"
          ? typeof options.loadVisibilityChoices === "function"
          : typeof options.loadPermissionChoices === "function";
        const definitionName = kind === "visibility" ? "visibility" : "permissions";
        if (!live) {
          openPopup(button, entries(choices[kind]), "listbox", draft[kind]);
          return;
        }
        if (popupOwner === button) { closePopup(); return; }
        openPopup(button, [{ label: "Loading " + definitionName + "…", disabled: true }], "listbox", draft[kind]);
        const version = visibilityRequestVersion;
        const destinationId = draft.destinationId;
        function stillCurrent() {
          return version === visibilityRequestVersion && popupOwner === button
            && draft.destinationId === destinationId && ensureCurrent();
        }
        function replaceEntries(items) {
          closePopup();
          openPopup(button, items, "listbox", draft[kind]);
        }
        Promise.resolve().then(() => kind === "visibility"
          ? options.loadVisibilityChoices(destinationId)
          : options.loadPermissionChoices(destinationId)).then(items => {
          if (!stillCurrent()) return;
          choices[kind] = items;
          paintPolicies();
          replaceEntries(items.length ? entries(items) : [{ label: "No " + definitionName + " definitions", disabled: true }]);
        }).catch(() => {
          if (stillCurrent()) replaceEntries([{ label: "Could not load " + definitionName + ". Reopen to retry.", disabled: true }]);
        });
      });
    }
    listen(popup, "keydown", event => {
      const buttons = Array.from(popup.querySelectorAll("button:enabled"));
      const index = buttons.indexOf(root.activeElement);
      let next;
      if (event.key === "ArrowDown") next = (index + 1) % buttons.length;
      if (event.key === "ArrowUp") next = (index - 1 + buttons.length) % buttons.length;
      if (event.key === "Home") next = 0;
      if (event.key === "End") next = buttons.length - 1;
      if (next !== undefined && buttons[next]) { event.preventDefault(); buttons[next].focus(); }
      if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); closePopup(true); }
    });
    listen(document, "pointerdown", event => {
      const path = event.composedPath();
      if (popupOwner && !path.includes(popup) && !path.includes(popupOwner)) closePopup();
      if (activeField && !path.includes(activeField.editor)) finishEditing();
    });
    listen(body, "scroll", () => closePopup());
    listen(window, "resize", () => { closePopup(); measureDescription(); });
    listen(find(".expand-all"), "click", () => {
      const all = allDestinationsExpanded();
      for (const row of parents) { if (all) expanded.delete(row.id); else expanded.add(row.id); }
      paintTree();
    });
    const color = find(".color-input");
    color.value = draft.color;
    find(".swatch").style.background = draft.color;
    for (const button of [find(".color-change"), find(".swatch")]) listen(button, "click", () => color.click());
    listen(color, "input", () => { draft.color = color.value; find(".swatch").style.background = draft.color; });
    const file = find(".avatar-input");
    listen(find(".avatar-change"), "click", () => openPopup(find(".avatar-change"), [
      { label: "Choose image…", select: () => file.click() },
      { label: "Remove image", disabled: !draft.avatarUrl, select() {
        releaseAvatar(draft.avatarUrl);
        draft.avatarUrl = ""; file.value = ""; paintAvatar();
      } }
    ], "menu"));
    listen(file, "change", () => {
      const selected = file.files[0];
      if (!selected) return;
      if (!selected.type.startsWith("image/")) { announce("Choose an image file.", true); return; }
      releaseAvatar(draft.avatarUrl);
      draft.avatarUrl = URL.createObjectURL(selected);
      urls.add(draft.avatarUrl);
      if (options.onAvatarCreated) options.onAvatarCreated(draft.avatarUrl);
      paintAvatar();
    });
    listen(find(".cancel"), "click", () => destroy());
    listen(find(".close"), "click", () => destroy());
    listen(dialog, "cancel", event => {
      event.preventDefault();
      if (popupOwner) closePopup(true); else destroy();
    });
    listen(find(".save"), "click", async () => {
      if (submitting) return;
      finishEditing();
      if (!draft.name.trim()) { announce("Name is required.", true); startEditing(fields.get("name")); return; }
      const destination = getDestination();
      if (!destination || destination.selectable === false) { announce("Select a destination.", true); return; }
      if (!options.onSubmit) { announce("This standalone preview has no save connection."); return; }
      submitting = true;
      find(".save").disabled = true;
      try {
        const outcome = await options.onSubmit({ ...draft, name: draft.name.trim(), pronouns: draft.pronouns.trim(), description: draft.description.trim() });
        if (!destroyed) announce(outcome && outcome.status || "Member preview saved.");
      } catch (error) {
        if (!destroyed) announce(error.message || "Unable to save this member.", true);
      } finally {
        submitting = false;
        if (!destroyed) find(".save").disabled = !getDestination() || getDestination().selectable === false;
      }
    });

    listen(window, "focus", () => {});
    if (options.followTheme) {
      themeObserver = new MutationObserver(() => {
        host.dataset.theme = document.documentElement.dataset.theme === "dark" ? "dark" : "light";
      });
      themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    }
    paintTree(); paintPolicies(); paintAvatar();
    if (options.onCreated) options.onCreated(dialog, host);
    const cancelled = new Promise(resolve => abort.signal.addEventListener("abort", resolve, { once: true }));
    try { await Promise.race([loaded, cancelled]); } catch (error) { destroy(); throw error; }
    if (!ensureCurrent()) return null;
    dialog.showModal();
    find(".cancel").focus();

    // The dialog and stylesheet must be visible before measuring the selected row.
    // Scroll only the destination tree, leaving dialog focus and outer scrolling unchanged.
    const tree = find(".tree");
    const selectedAnchor = tree.querySelector('.anchor[aria-selected="true"]');
    if (selectedAnchor) {
      const rowRect = selectedAnchor.closest(".tree-row").getBoundingClientRect();
      const treeTop = tree.getBoundingClientRect().top + tree.clientTop;
      const treeBottom = treeTop + tree.clientHeight;
      if (rowRect.top < treeTop) {
        tree.scrollTop += Math.floor(rowRect.top - treeTop);
      } else if (rowRect.bottom > treeBottom) {
        tree.scrollTop += Math.ceil(rowRect.bottom - treeBottom);
      }
    }
    measureDescription();
    return {
      element: host, dialog, root, destroy,
      setTheme(theme) { host.dataset.theme = theme === "dark" ? "dark" : "light"; },
      getDraft() { finishEditing(); return { ...draft }; }
    };
  }

  window.PluralBridge = window.PluralBridge || {};
  window.PluralBridge.addMemberView = Object.freeze({ open });
})();
