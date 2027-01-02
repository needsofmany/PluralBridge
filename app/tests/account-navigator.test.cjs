const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const src = path.resolve(__dirname, "../src/js");
const source = fs.readFileSync(path.join(src, "navigator.js"), "utf8");

// Exercise the real navigator in a minimal DOM, with only the transport and
// card constructor substituted. Expose private state to seed server map rows.
class Element {
    constructor(tag) {
        this.tagName = tag;
        this.children = [];
        this.attributes = {};
        this.className = "";
        this.style = { setProperty() {} };
        this.clientHeight = 100;
        this.scrollHeight = 100;
        this.scrollTop = 0;
        this.listeners = {};
        this.classList = {
            add: c => { if (!this.className.split(" ").includes(c)) this.className += " " + c; },
            toggle: (c, on) => {
                this.className = this.className.split(" ").filter(x => x !== c).join(" ");
                if (on) this.classList.add(c);
            }
        };
    }
    setAttribute(k, v) {
        this.attributes[k] = String(v);
        if (k === "class") this.className = String(v);
    }
    getAttribute(k) { return this.attributes[k] ?? null; }
    addEventListener(k, cb) { this.listeners[k] = cb; }
    appendChild(n) { n.remove(); n.parentElement = this; this.children.push(n); return n; }
    replaceChildren(...nodes) {
        for (const old of this.children) old.parentElement = null;
        this.children = [];
        for (const n of nodes) this.appendChild(n);
    }
    remove() {
        if (this.parentElement) {
            const p = this.parentElement;
            p.children = p.children.filter(n => n !== this);
            this.parentElement = null;
        }
    }
    after(n) {
        const p = this.parentElement;
        n.parentElement = p;
        p.children.splice(p.children.indexOf(this) + 1, 0, n);
    }
    matches(q) {
        if (q.startsWith(".")) return q.slice(1).split(".").every(c => this.className.split(" ").includes(c));
        const m = q.match(/^\[([^=]+)="([^"]+)"\]$/);
        return !!m && this.getAttribute(m[1]) === m[2];
    }
    querySelectorAll(q) {
        return this.children.flatMap(n => [...(n.matches(q) ? [n] : []), ...n.querySelectorAll(q)]);
    }
    querySelector(q) { return this.querySelectorAll(q)[0] || null; }
}

const anchor = (key, type = "system", parent = null) =>
    ({ pathKey: key, objectType: type, objectId: key, parentPathKey: parent, anchorName: key, nodeLabel: type + ": " + key });
const member = (key, parent, id) =>
    ({ pathKey: key, objectType: "member", objectId: id, parentPathKey: parent, nodeLabel: "Member: " + id });
const profile = id => ({ memberId: id, displayName: id, placementVisibilityMode: "explicit",
    placementVisibilityTypeId: 2, placementPermissionMode: "explicit", placementPermissionCode: "owner" });
const fixture = [anchor("a"), member("a1", "a", "one"), anchor("b", "group", "a"),
    member("b1", "b", "ONE"), member("b2", "b", "two"), anchor("c", "place"), member("c1", "c", "three")];
const tick = () => new Promise(resolve => setImmediate(resolve));

function harness({ workspace = true, map = fixture, read, leave } = {}) {
    const tree = new Element("div");
    const detail = new Element("div");
    const calls = [];
    const cards = [];
    const writes = [];
    const toolbar = [];
    const document = { createElement: t => new Element(t), createElementNS: (_, t) => new Element(t) };
    const bridge = {
        developerTools: { workspaceTreeEnabled: workspace, databaseWritesDisabled: false },
        dialogTree: { dialogOutlineIcon: type => { const el = new Element("svg"); el.setAttribute("data-type", type); return el; } },
        memberToolbar: { setAddMenuEnabled: enabled => toolbar.push(enabled) },
        memberChanges: { requestLeave: fn => leave ? leave(fn) : fn() },
        members: { saveMemberProfile: async (...args) => { writes.push(args); return { saved: true }; } },
        createMemberAccordion: (p, options) => {
            const card = new Element("details");
            card.className = "member-card";
            card.applyWorkspaceAvatar = () => true;
            cards.push({ profile: p, options, card });
            return card;
        },
        apiClient: {
            readWorkspaceMemberDetails: async (ctx, key, signal, skip) => {
                calls.push(["workspace", ctx, key, skip, signal]);
                return read ? read(key, skip, signal) : map.filter(r => r.parentPathKey === key && r.objectType === "member").slice(skip, skip + 20).map(r => profile(r.objectId));
            },
            readWorkspaceMemberAvatars: async (ctx, key, signal, _, __, skip) => {
                calls.push(["avatar", ctx, key, skip, signal]); return [];
            },
            readAnchorMemberProfiles: async (type, name, signal, id, branch) => {
                calls.push(["legacy", branch, id, 0, signal]);
                return read ? read(id, 0, signal) : map.filter(r => r.parentPathKey === id && r.objectType === "member").map(r => profile(r.objectId));
            }
        }
    };
    const window = { PluralBridge: bridge, requestAnimationFrame() {}, setTimeout: fn => fn() };
    const ctx = vm.createContext({ window, document, AbortController, console: { error() {}, warn() {} } });
    const instrumented = source.replace("    return {\n        mount: mount,", `    return {
        seed: function (map, treeEl, detailEl) {
            rows = map; tree = treeEl; detail = detailEl;
            contextId = workspaceTreeEnabled() ? "ctx" : null;
            initializeExpansionForAccount("acct", rows); renderTree();
        },
        chooseAccount: function () { selectAccount(accountNavigationRow()); },
        chooseMember: function (row) { selectMember(row); },
        nextPage: loadNextAccountMemberPage,
        abort: beginRequest,
        accountMemberCount: accountMemberCount,
        allExpanded: allOccurrencesExpanded,
        mount: mount,`);
    assert.notEqual(instrumented, source);
    vm.runInContext(instrumented, ctx);
    const nav = bridge.navigator;
    nav.seed(map, tree, detail);
    return { nav, tree, detail, calls, cards, writes, toolbar };
}

test("My account is a selectable UI root with the existing icon; the real map is unchanged", () => {
    const h = harness();
    assert.equal(h.tree.children.length, fixture.length + 1);
    assert.equal(h.tree.children[0].querySelector(".member-tree-node-text").textContent, "My account");
    assert.equal(h.tree.children[0].querySelector(".member-tree-node-icon").getAttribute("data-type"), "account");
    assert.equal(h.tree.children[0].querySelector(".member-system-tree-toggle").getAttribute("aria-expanded"), "true");
    assert.equal(h.nav.getMapSnapshot().rows.length, fixture.length);
    assert.ok(h.nav.getMapSnapshot().rows.every(r => r.objectType !== "account"));
    h.nav.toggleAllExpansion();
    assert.equal(h.tree.children.length, 1);
    assert.equal(h.nav.allExpanded(), false);
    h.nav.toggleAllExpansion();
    assert.equal(h.tree.children.length, fixture.length + 1);
    assert.equal(h.nav.allExpanded(), true);
});

test("account selection reads real occurrences, deduplicates members, hides policy controls", async () => {
    const h = harness();
    h.tree.children[0].querySelector(".member-system-node-button").listeners.click({ detail: 0 });
    await tick();
    assert.equal(h.nav.getMapSnapshot().selectedPathKey, "account:acct");
    assert.equal(h.nav.getSelectedAnchor(), null);
    assert.equal(h.nav.accountMemberCount(), 3);
    assert.equal(h.detail.querySelector(".output-heading").textContent, "My account (3)");
    assert.deepEqual(h.cards.map(c => c.profile.memberId), ["one", "two", "three"]);
    assert.ok(h.cards.every(c => c.options.showPlacementPolicies === false && c.options.allowProfileEditing));
    assert.ok(h.cards.every(c => !("visibilityTypeId" in c.profile) && !("permission" in c.profile)));
    assert.deepEqual(h.calls.filter(c => c[0] === "workspace").map(c => c[2]), ["a", "b", "c"]);
    assert.deepEqual(h.calls.filter(c => c[0] === "avatar").map(c => c[2]), ["a", "b", "c"]);
    assert.equal(h.tree.children[0].querySelector(".navigator-anchor-edit-link"), null);
    await h.cards[0].options.saveProfile({ displayName: "Edited", visibilityMode: "explicit", permissionMode: "explicit" });
    assert.equal(h.writes[0][2].objectId, "a");
    assert.equal(h.writes[0][3].displayName, "Edited");
    assert.ok(!("visibilityMode" in h.writes[0][3]) && !("permissionMode" in h.writes[0][3]));
});

test("the legacy profile path also uses real anchors and unique members", async () => {
    const h = harness({ workspace: false });
    h.nav.chooseAccount();
    await tick();
    assert.equal(h.cards.length, 3);
    assert.deepEqual(h.calls.map(c => c[2]), ["a", "b", "c"]);
    assert.equal(h.calls.some(c => c[0] === "avatar"), false);
});

test("an empty map retains a selectable account root", async () => {
    const h = harness({ map: [] });
    h.nav.chooseAccount();
    await tick();
    assert.equal(h.tree.children.length, 1);
    assert.equal(h.nav.getSelectedAnchor(), null);
    assert.equal(h.detail.querySelector(".output-heading").textContent, "My account (0)");
    assert.equal(h.calls.length, 0);
});

test("one anchor can span multiple detail windows without repeating members", async () => {
    const map = [anchor("a"), ...Array.from({ length: 45 }, (_, i) => member("m" + i, "a", "m" + i))];
    const h = harness({ map });
    h.nav.chooseAccount();
    await tick();
    assert.equal(h.cards.length, 45);
    assert.deepEqual(h.calls.filter(c => c[0] === "workspace").map(c => c[3]), [0, 20, 40]);
});

test("aborted account loads discard a late response", async () => {
    let resolve;
    const h = harness({ read: () => new Promise(r => { resolve = r; }) });
    h.nav.chooseAccount();
    const signal = h.calls[0][4];
    h.nav.abort();
    assert.equal(signal.aborted, true);
    resolve([profile("one")]);
    await tick();
    assert.equal(h.cards.length, 0);
});

test("an unreturned profile can be recovered from another authorized occurrence", async () => {
    const h = harness({ read: key => key === "a" ? [] : key === "b" ? [profile("ONE"), profile("two")] : [profile("three")] });
    h.nav.chooseAccount();
    await tick();
    assert.equal(h.cards.length, 3);
    await h.cards[0].options.saveProfile({ displayName: "Edited" });
    assert.equal(h.writes[0][2].objectId, "b");
});

test("the leave guard can defer account selection", () => {
    let pending;
    const h = harness({ leave: fn => { pending = fn; } });
    h.nav.chooseAccount();
    assert.equal(h.calls.length, 0);
    assert.equal(h.nav.getMapSnapshot().selectedPathKey, "");
    pending();
    assert.equal(h.nav.getMapSnapshot().selectedPathKey, "account:acct");
});

test("card source and served copies are identical; policies are opt-out only", () => {
    for (const rel of ["js/navigator.js", "js/member-card.js", "js/members.js", "css/members.css"]) {
        const local = fs.readFileSync(path.resolve(src, "..", rel));
        const served = fs.readFileSync(path.resolve(src, "../../../api/PluralBridge.Api/PluralBridge.Api/wwwroot/app", rel));
        assert.deepEqual(local, served);
    }
    const card = fs.readFileSync(path.join(src, "member-card.js"), "utf8");
    assert.match(card, /const showPlacementPolicies = !options \|\| options.showPlacementPolicies !== false/);
    assert.match(card, /if \(showPlacementPolicies\) summary.appendChild\(sharingLabel\)/);
    assert.match(card, /if \(showPlacementPolicies && previewHeader && window.PluralBridge.members/);
    assert.match(card, /if \(showPlacementPolicies && changes && marked.indexOf\(sharingButton\)/);
    assert.match(card, /accountArchiveButton.textContent = isArchived === true \? "Restore Member" : "Archive Member"/);
});
