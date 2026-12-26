/** Sample-only fronting screen. Changes live in this page instance and never reach the API. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.frontingDemo = (function () {
    "use strict";
    const minute = 60000, hour = 60 * minute, day = 24 * hour;
    const members = [
        ["Alex", "#367eb5"], ["Jamie", "#a64e82"], ["Morgan", "#37866f"], ["Taylor", "#a56b25"],
        ["Casey", "#735bb0"], ["Riley", "#347d8d"], ["Sam", "#b35a50"], ["Jordan", "#657a3a"],
        ["Avery", "#4774c2"], ["Quinn", "#a858a0"], ["Charlie", "#87633c"], ["Drew", "#467e7e"]
    ].map(([name, color], id) => ({ id, name, color }));
    const fmt = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const full = new Intl.DateTimeFormat("en-US", { year: "numeric", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
    const intersects = (r, start, end, now) => r.start < end && (r.end === null ? now : r.end) > start;
    function localInput(t) {
        const d = new Date(t);
        return new Date(t - d.getTimezoneOffset() * minute).toISOString().slice(0, 16);
    }
    function duration(ms) {
        const m = Math.max(0, Math.floor(ms / minute));
        return [Math.floor(m / 1440) ? Math.floor(m / 1440) + "d" : "", Math.floor(m / 60) % 24 ? Math.floor(m / 60) % 24 + "h" : "", m % 60 + "m"].filter(Boolean).join(" ");
    }
    function make(tag, cls, text) {
        const node = document.createElement(tag);
        if (cls) node.className = cls;
        if (text !== undefined) node.textContent = text;
        return node;
    }
    function button(label, fn, cls) {
        const b = make("button", cls, label); b.type = "button"; b.addEventListener("click", fn); return b;
    }
    function dragScroll(node, beginPan = null) {
        const timeline = typeof beginPan === "function";
        let pending = null, suppress = false;
        node.addEventListener("pointerdown", e => {
            if (e.isPrimary === false) return;
            suppress = false;
            if (e.pointerType !== "mouse" && !(timeline && e.pointerType === "touch")) return;
            if (e.button !== 0) return;
            pending = null;
            node.classList.toggle("fd-dragging", false);
            const interactive = e.target.closest("input, select, button, a");
            // The timeline's interval buttons are both click targets and drag surfaces.
            if (interactive && !(timeline && interactive.closest(".fd-bar"))) return;
            // Preserve ordinary scrollbar dragging.
            if (e.pointerType === "mouse" && e.target === node && e.clientX >= node.getBoundingClientRect().left + node.clientWidth) return;
            pending = { id: e.pointerId, pointerType: e.pointerType, x: e.clientX, y: e.clientY, top: node.scrollTop, left: node.scrollLeft, moved: false, axis: null, pan: timeline ? beginPan() : null };
        });
        node.addEventListener("pointermove", e => {
            if (!pending || pending.id !== e.pointerId || (pending.pointerType === "mouse" && !(e.buttons & 1))) return;
            const dx = e.clientX - pending.x, dy = e.clientY - pending.y;
            if (!pending.moved && Math.hypot(dx, dy) < 5) return;
            if (!pending.moved) {
                pending.axis = timeline ? (Math.abs(dx) > Math.abs(dy) ? "horizontal" : "vertical") : "both";
                // Leave touch vertical scrolling to the browser.
                if (pending.pointerType === "touch" && pending.axis === "vertical") { pending = null; return; }
                pending.moved = true;
                node.setPointerCapture(e.pointerId);
                node.classList.toggle("fd-dragging", true);
            }
            if (pending.axis === "horizontal") pending.pan(dx);
            else {
                node.scrollTop = pending.top - dy;
                if (pending.axis === "both") node.scrollLeft = pending.left - dx;
            }
            e.preventDefault();
        });
        function finish(e) {
            if (!pending || (e.pointerId !== undefined && pending.id !== e.pointerId)) return;
            if (pending.moved) suppress = true;
            pending = null;
            node.classList.toggle("fd-dragging", false);
        }
        node.addEventListener("pointerup", finish);
        node.addEventListener("pointercancel", finish);
        node.addEventListener("lostpointercapture", finish);
        node.addEventListener("click", e => {
            // Consume the mouse click synthesized after a drag, but allow keyboard activation.
            if (suppress && e.detail !== 0) {
                suppress = false;
                e.preventDefault();
                e.stopPropagation();
            }
        }, true);
    }
    function render() {
        const output = document.getElementById("appOutput");
        if (!output) return;
        const now = () => Date.now();
        const initial = Math.floor(now() / minute) * minute;
        const earliest = initial - 60 * day;
        const records = [];
        for (let d = 0; d < 60; d++) {
            for (let i = 0; i < members.length; i++) {
                if (d > 0 && (i + d) % 5 === 0) continue;
                const start = initial - d * day - (2 + (i * 97 + d * 43) % 1200 / 60) * hour;
                records.push({ id: i, start, end: Math.min(initial, start + (1 + (i + d) % 4) * hour) });
            }
        }
        records.push({ id: 0, start: initial - 80 * minute, end: null }, { id: 2, start: initial - 25 * minute, end: null });
        records.filter(r => r.end === null).forEach(open => {
            records.filter(r => r.id === open.id && r.end !== null && r.end > open.start).forEach(r => { r.end = Math.max(r.start, open.start); });
        });
        const hiddenMembers = new Set();
        let end = initial + minute, start = end - day, preset = "1D";
        let query = "", filtersOpen = true;
        const maxTime = () => Math.max(initial + minute, Math.ceil(now() / minute) * minute);
        const active = () => records.filter(r => r.end === null);
        const page = make("section", "fd-page");
        page.dataset.shellScreen = "fronting-demo";
        page.innerHTML = `
            <header class="fd-title"><h2>Fronting</h2><span>Demo sample data · Example 9</span></header>
            <section class="fd-section">
                <div class="fd-heading"><h3>Current front</h3><div class="fd-actions"><button type="button" data-fd="add">+ Add members</button><button type="button" data-fd="end-all" class="fd-danger">End all</button></div></div>
                <div class="fd-card fd-current" data-fd="current" tabindex="0" aria-label="Current front members"></div>
                <div class="fd-card fd-add" data-fd="picker" hidden>
                    <div class="fd-heading"><strong>Add members to front</strong><button type="button" data-fd="cancel-add">Cancel</button></div>
                    <div class="fd-picker-list" data-fd="choices"></div><button type="button" class="fd-primary" data-fd="confirm-add">Start fronting</button>
                </div>
            </section>
            <section class="fd-section">
                <div class="fd-heading"><h3>Fronting history</h3><button type="button" data-fd="filter-toggle" aria-expanded="true">Hide member filters</button></div>
                <div class="fd-card fd-history">
                    <div class="fd-toolbar"><div class="fd-presets" data-fd="presets" aria-label="Time range"></div><button type="button" data-fd="custom" aria-expanded="false" aria-controls="fd-custom-panel">Custom<span class="fd-chevron" aria-hidden="true">›</span></button><button type="button" data-fd="latest">Latest</button><button type="button" data-fd="reset">Reset</button></div>
                    <div class="fd-custom" id="fd-custom-panel" data-fd="custom-panel" hidden>
                        <form data-fd="exact"><label>Start <input type="datetime-local" data-fd="start-input" required></label><label>End <input type="datetime-local" data-fd="end-input" required></label><button type="submit">Apply range</button></form>
                        <form data-fd="length"><label>Duration <input type="number" min="1" step="1" value="24" data-fd="amount" required></label><label>Unit <select data-fd="unit"><option value="60000">Minutes</option><option value="3600000" selected>Hours</option><option value="86400000">Days</option></select></label><button type="submit">Apply duration</button></form>
                        <div data-fd="error" role="alert" class="fd-danger"></div>
                    </div>
                     <div class="fd-grid" data-fd="grid">
                        <aside class="fd-filter" data-fd="filter"><strong data-fd="filter-count"></strong><input type="search" data-fd="search" placeholder="Find members" aria-label="Find members"><button type="button" class="fd-toggle-all" data-fd="all"></button><div class="fd-filter-list" data-fd="filter-list" tabindex="0" aria-label="Members in range"></div></aside>
                        <div class="fd-chart" data-fd="chart">
                            <div class="fd-chart-navigation" data-fd="chart-navigation"><div class="fd-range" data-fd="range" aria-live="polite"></div></div>
                            <div class="fd-chart-axis"><span>Member</span><div class="fd-axis" data-fd="axis"></div></div>
                            <div class="fd-chart-body" data-fd="timeline" tabindex="0" aria-label="Fronting timeline"></div>
                        </div>
                    </div>
                    <div class="fd-overview" data-fd="overview"><div class="fd-heading"><strong>Overview timeline</strong><span data-fd="duration"></span></div>
                        <div class="fd-overview-labels"><span data-fd="overview-start"></span><span data-fd="overview-end"></span></div>
                        <div class="fd-overview-navigation" data-fd="overview-navigation"><button type="button" data-fd="prev" aria-label="Previous time window" title="Previous time window">‹</button><div class="fd-track" data-fd="track"><div class="fd-density" data-fd="density"></div><div class="fd-window" data-fd="window" tabindex="0" aria-label="Move selected time window" role="slider"></div><button type="button" class="fd-handle fd-left" data-fd="left" role="slider" aria-label="Range start"></button><button type="button" class="fd-handle fd-right" data-fd="right" role="slider" aria-label="Range end"></button></div><button type="button" data-fd="next" aria-label="Next time window" title="Next time window">›</button></div>
                        <div class="fd-overview-labels"><span data-fd="min"></span><span data-fd="max"></span></div>
                    </div>
                    <div class="fd-detail" data-fd="detail" role="status">Select a fronting interval to view its details.</div>
                </div>
            </section>
            <section class="fd-section"><div class="fd-heading"><h3>Fronting records</h3><span data-fd="record-count"></span></div><div class="fd-card fd-records" data-fd="records" tabindex="0" aria-label="Fronting records"><table><thead><tr><th>Member</th><th>Started</th><th>Ended</th><th>Duration</th></tr></thead><tbody data-fd="record-body"></tbody></table></div></section>`;
        output.replaceChildren(page);
        const get = key => page.querySelector('[data-fd="' + key + '"]');
        const ranges = [["1h", hour], ["5h", 5 * hour], ["12h", 12 * hour], ["1D", day], ["1W", 7 * day], ["1M", 30 * day], ["All", 60 * day]];
        const avatar = member => { const el = make("span", "fd-avatar", member.name[0]); el.style.backgroundColor = member.color; return el; };
        function memberLabel(m) { const el = make("span", "fd-member"); el.append(avatar(m), make("span", "", m.name)); return el; }
        function paintCurrent() {
            const node = get("current"), scroll = node.scrollTop;
            node.replaceChildren();
            active().forEach(r => {
                const row = make("div", "fd-current-row");
                row.append(memberLabel(members[r.id]), make("span", "", "Since " + fmt.format(r.start)), make("span", "fd-elapsed", duration(now() - r.start)), button("End", () => { r.end = now(); paintCurrent(); paintHistory(); }, "fd-danger"));
                node.append(row);
            });
            if (!active().length) node.append(make("p", "fd-empty", "No members currently fronting."));
            node.scrollTop = scroll;
            get("end-all").disabled = active().length === 0;
            get("add").disabled = active().length === members.length;
        }
        get("add").onclick = () => {
            const choices = get("choices"); choices.replaceChildren();
            const activeIds = new Set(active().map(r => r.id));
            members.filter(m => !activeIds.has(m.id)).forEach(m => {
                const label = make("label", "fd-choice"), check = make("input");
                check.type = "checkbox"; check.value = m.id; label.append(check, memberLabel(m)); choices.append(label);
            });
            get("picker").hidden = false;
        };
        get("cancel-add").onclick = () => { get("picker").hidden = true; };
        get("confirm-add").onclick = () => {
            const ids = new Set(active().map(r => r.id));
            get("choices").querySelectorAll("input:checked").forEach(c => {
                const id = Number(c.value); if (!ids.has(id)) records.push({ id, start: now(), end: null });
            });
            get("picker").hidden = true; paintCurrent(); paintHistory();
        };
        get("end-all").onclick = () => { active().forEach(r => { r.end = now(); }); paintCurrent(); paintHistory(); };
        function setRange(a, b, kind = "Custom") {
            const cap = maxTime();
            start = clamp(a, earliest, cap - minute);
            end = clamp(b, start + minute, cap);
            preset = kind; paintHistory();
        }
        function move(delta) {
            const span = end - start, a = clamp(start + delta, earliest, maxTime() - span);
            setRange(a, a + span, preset);
        }
        ranges.forEach(([label, span]) => {
            const b = button(label, () => {
                const right = label === "All" ? maxTime() : Math.min(maxTime(), Math.max(end, earliest + span));
                setRange(label === "All" ? earliest : right - span, right, label);
            });
            b.dataset.range = label; get("presets").append(b);
        });
        get("latest").onclick = () => move(maxTime() - end);
        get("prev").onclick = () => move(start - end);
        get("next").onclick = () => move(end - start);
        function setCustomOpen(open) {
            get("custom-panel").hidden = !open;
            get("custom").setAttribute("aria-expanded", String(open));
        }
        get("custom").onclick = () => {
            setCustomOpen(get("custom-panel").hidden);
            syncInputs();
        };
        get("reset").onclick = () => {
            hiddenMembers.clear();
            query = "";
            get("search").value = "";
            setFiltersOpen(true);
            setCustomOpen(false);
            get("amount").value = "24";
            get("unit").value = "3600000";
            get("detail").textContent = "Select a fronting interval to view its details.";
            ["filter-list", "timeline", "records"].forEach(key => { get(key).scrollTop = 0; });
            setRange(initial + minute - day, initial + minute, "1D");
        };
        function syncInputs() {
            get("start-input").value = localInput(start); get("end-input").value = localInput(end);
            get("error").textContent = "";
        }
        get("exact").onsubmit = e => {
            e.preventDefault();
            const a = new Date(get("start-input").value).getTime(), b = new Date(get("end-input").value).getTime();
            if (!Number.isFinite(a) || !Number.isFinite(b) || a < earliest || b > maxTime() || b - a < minute) {
                get("error").textContent = "Choose a valid range within the overview timeline."; return;
            }
            setRange(a, b);
        };
        get("length").onsubmit = e => {
            e.preventDefault(); const span = Number(get("amount").value) * Number(get("unit").value);
            if (!Number.isFinite(span) || span < minute || span > maxTime() - earliest) { get("error").textContent = "Duration must fit within the available history."; return; }
            const b = Math.min(maxTime(), Math.max(end, earliest + span)); setRange(b - span, b);
        };
        function setFiltersOpen(open) {
            filtersOpen = open;
            get("filter").hidden = !filtersOpen;
            get("grid").classList.toggle("fd-collapsed", !filtersOpen);
            get("filter-toggle").textContent = filtersOpen ? "Hide member filters" : "Show member filters";
            get("filter-toggle").setAttribute("aria-expanded", String(filtersOpen));
        }
        get("filter-toggle").onclick = () => setFiltersOpen(!filtersOpen);
        get("search").oninput = () => { query = get("search").value.toLowerCase(); paintFilters(); };
        let inRange = [], visible = [];
        function paintFilters() {
            const list = get("filter-list"), scroll = list.scrollTop;
            const focusId = document.activeElement?.dataset.memberId;
            list.replaceChildren();
            inRange.filter(m => m.name.toLowerCase().includes(query)).forEach(m => {
                const label = make("label", "fd-choice"), check = make("input"); check.type = "checkbox";
                check.checked = !hiddenMembers.has(m.id); check.dataset.memberId = m.id;
                check.onchange = () => { if (check.checked) hiddenMembers.delete(m.id); else hiddenMembers.add(m.id); paintHistory(); };
                label.append(check, memberLabel(m)); list.append(label);
            });
            if (!list.children.length) list.append(make("p", "fd-empty", "No matching members."));
            list.scrollTop = scroll;
            if (focusId !== undefined) list.querySelector('[data-member-id="' + focusId + '"]')?.focus({ preventScroll: true });
            const count = inRange.filter(m => !hiddenMembers.has(m.id)).length;
            get("filter-count").textContent = count + " of " + inRange.length + " members shown";
            const all = count === inRange.length;
            get("all").textContent = (all ? "Hide" : "Show") + " all in range: " + fmt.format(start) + " to " + fmt.format(end);
            get("all").disabled = !inRange.length;
            get("all").onclick = () => { inRange.forEach(m => all ? hiddenMembers.add(m.id) : hiddenMembers.delete(m.id)); paintHistory(); };
        }
        function percent(t) { return (t - start) / (end - start) * 100; }
        function paintHistory() {
            const t = now(), matching = records.filter(r => intersects(r, start, end, t));
            inRange = members.filter(m => matching.some(r => r.id === m.id));
            visible = matching.filter(r => !hiddenMembers.has(r.id));
            get("range").textContent = full.format(start) + " – " + full.format(end);
            get("presets").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.range === preset)));
            get("custom").classList.toggle("fd-selected", preset === "Custom");
            get("prev").disabled = start <= earliest; get("next").disabled = end >= maxTime(); get("latest").disabled = end >= maxTime();
            syncInputs(); paintFilters();
            const axis = get("axis"); axis.replaceChildren();
            const span = end - start;
            for (let i = 0; i <= 4; i++) {
                const tick = make("span", "fd-tick", span <= day ? new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit" }).format(start + span * i / 4) : new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" }).format(start + span * i / 4));
                tick.style.left = i * 25 + "%"; axis.append(tick);
            }
            const timeline = get("timeline"), y = timeline.scrollTop; timeline.replaceChildren();
            inRange.filter(m => !hiddenMembers.has(m.id)).forEach(m => {
                const row = make("div", "fd-timeline-row"), lane = make("div", "fd-lane");
                row.append(memberLabel(m), lane);
                visible.filter(r => r.id === m.id).forEach(r => {
                    const finish = r.end ?? t, a = Math.max(r.start, start), b = Math.min(finish, end);
                    const detail = m.name + " · " + full.format(r.start) + " to " + (r.end === null ? "Now" : full.format(r.end)) + " · " + duration(finish - r.start);
                    const bar = button("", () => { get("detail").textContent = detail; }, "fd-bar");
                    bar.title = detail; bar.setAttribute("aria-label", detail);
                    bar.style.left = percent(a) + "%"; bar.style.width = (percent(b) - percent(a)) + "%"; bar.style.backgroundColor = m.color; lane.append(bar);
                });
                timeline.append(row);
            });
            if (!timeline.children.length) timeline.append(make("p", "fd-empty", "No fronting intervals selected."));
            timeline.scrollTop = y;
            const body = get("record-body"), tableScroll = get("records").scrollTop; body.replaceChildren();
            visible.slice().sort((a, b) => b.start - a.start).forEach(r => {
                const tr = make("tr"), name = make("td"); name.append(memberLabel(members[r.id]));
                tr.append(name, make("td", "", full.format(r.start)), make("td", "", r.end === null ? "Now" : full.format(r.end)), make("td", "", duration((r.end ?? t) - r.start))); body.append(tr);
            });
            get("records").scrollTop = tableScroll;
            get("record-count").textContent = visible.length + " records";
            paintOverview();
        }
        function paintOverview() {
            const cap = maxTime(), span = cap - earliest, pct = v => (v - earliest) / span * 100;
            const win = get("window");
            const leftPct = pct(start), rightPct = pct(end);
            win.style.left = leftPct + "%"; win.style.width = (rightPct - leftPct) + "%";
            // Keep both 20px handles inside the track, including the first and last minute.
            // The lower part of the selected window remains available for dragging the window.
            get("left").style.left = "clamp(0px, calc(" + leftPct + "% - 20px), calc(100% - 40px))";
            get("right").style.left = "clamp(20px, " + rightPct + "%, calc(100% - 20px))";
            get("overview-start").textContent = "Start: " + full.format(start);
            get("overview-end").textContent = "End: " + full.format(end);
            get("duration").textContent = duration(end - start);
            get("min").textContent = fmt.format(earliest); get("max").textContent = fmt.format(cap);
            [[get("left"), start, earliest, end - minute], [get("right"), end, start + minute, cap], [win, start, earliest, cap - (end - start)]].forEach(([el, val, lo, hi]) => {
                el.setAttribute("aria-valuemin", String(lo)); el.setAttribute("aria-valuemax", String(hi)); el.setAttribute("aria-valuenow", String(val)); el.setAttribute("aria-valuetext", full.format(val));
            });
            const density = get("density"); density.replaceChildren();
            for (let i = 0; i < 60; i++) {
                const a = earliest + span * i / 60, b = earliest + span * (i + 1) / 60;
                const col = make("span"); col.style.height = Math.min(100, records.filter(r => intersects(r, a, b, now())).length * 7) + "%"; density.append(col);
            }
        }
        const track = get("track");
        let drag = null;
        track.addEventListener("pointerdown", e => {
            if (e.button !== 0) return;
            const type = e.target.closest(".fd-left") ? "left" : e.target.closest(".fd-right") ? "right" : e.target.closest(".fd-window") ? "window" : null;
            if (!type) return;
            drag = { type, id: e.pointerId, x: e.clientX, a: start, b: end, span: maxTime() - earliest, width: track.getBoundingClientRect().width };
            track.setPointerCapture(e.pointerId); e.preventDefault();
        });
        track.addEventListener("pointermove", e => {
            if (!drag || drag.id !== e.pointerId) return;
            const delta = Math.round((e.clientX - drag.x) / drag.width * drag.span / minute) * minute;
            if (drag.type === "left") setRange(clamp(drag.a + delta, earliest, drag.b - minute), drag.b);
            else if (drag.type === "right") setRange(drag.a, clamp(drag.b + delta, drag.a + minute, maxTime()));
            else { const a = clamp(drag.a + delta, earliest, maxTime() - (drag.b - drag.a)); setRange(a, a + drag.b - drag.a, preset); }
        });
        ["pointerup", "pointercancel", "lostpointercapture"].forEach(ev => track.addEventListener(ev, () => { drag = null; }));
        [["left", -1], ["right", 1], ["window", 0]].forEach(([key, side]) => get(key).addEventListener("keydown", e => {
            if (e.target !== get(key) || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
            e.preventDefault(); const delta = (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? hour : minute);
            if (side === -1) setRange(clamp(start + delta, earliest, end - minute), end);
            else if (side === 1) setRange(start, clamp(end + delta, start + minute, maxTime()));
            else move(delta);
        }));
        ["current", "choices", "filter-list", "records"].forEach(key => dragScroll(get(key)));
        dragScroll(get("timeline"), () => {
            const originalStart = start, span = end - start, originalPreset = preset;
            const axisWidth = Math.max(1, get("axis").getBoundingClientRect().width);
            return dx => {
                // Drag the content with the pointer: right goes back in time, left goes forward.
                const delta = Math.round(-dx / axisWidth * span / minute) * minute;
                const a = clamp(originalStart + delta, earliest, maxTime() - span);
                if (a !== start) setRange(a, a + span, originalPreset);
            };
        });
        paintCurrent(); paintHistory();
        const timer = setInterval(() => {
            if (!page.isConnected) { clearInterval(timer); return; }
            active().forEach((r, i) => { const el = get("current").querySelectorAll(".fd-elapsed")[i]; if (el) el.textContent = duration(now() - r.start); });
        }, minute);
    }
    return { render };
})();
