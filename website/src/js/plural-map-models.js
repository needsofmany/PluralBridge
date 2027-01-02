/* Canonical Plural Map examples.
 * Include this script (defer) and plural-map-models.css, then place
 * <div data-plural-map-models></div> wherever the examples belong.
 * Each mount receives its own native, independently expandable details.
 */
(function () {
    "use strict";

    const svgNamespace = "http://www.w3.org/2000/svg";
    const legend = "Indentation illustrates placement or structural membership; annotations show other relationships or statuses. A Member shown in multiple locations is the same Member.";

    // Icon geometry is defined once and shared by every tree node.
    const icons = {
        account: [["rect", {"x": "3", "y": "3", "width": "18", "height": "18", "rx": "3"}], ["circle", {"cx": "12", "cy": "9", "r": "3"}], ["path", {"d": "M7 17v-1a5 5 0 0 1 10 0v1"}]],
        system: [["rect", {"x": "16", "y": "16", "width": "6", "height": "6", "rx": "1"}], ["rect", {"x": "2", "y": "16", "width": "6", "height": "6", "rx": "1"}], ["rect", {"x": "9", "y": "2", "width": "6", "height": "6", "rx": "1"}], ["path", {"d": "M5 16v-3a1 1 0 0 1 1-1h12a1 1 0 0 1 1 1v3M12 12V8"}]],
        member: [["path", {"d": "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2"}], ["circle", {"cx": "12", "cy": "7", "r": "4"}]],
        group: [["path", {"d": "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"}], ["circle", {"cx": "9", "cy": "7", "r": "4"}]],
        note: [["path", {"d": "M5 3h14v18H5zM8 8h8M8 12h8M8 16h5"}]],
        history: [["circle", {"cx": "12", "cy": "12", "r": "9"}], ["path", {"d": "M12 6v6l4 2"}]],
        place: [["path", {"d": "M3 10 12 2l9 8v11H3zM9 21v-9h6v9"}]]
    };

    // Tree rows are [icon kind, label, optional nested rows].
    const models = [
        {
            title: "Simple Single-System Plural Map",
            intro: "A person signs in and has one System.",
            tree: [
                ["account", "Account", [
                    ["system", "System: The Harbor", [
                        ["member", "Member: A"],
                        ["member", "Member: B"],
                        ["member", "Member: C"],
                        ["group", "Group: Dancers", [
                            ["member", "Member: B"],
                            ["group", "Group: Ballet", [
                                ["member", "Member: A"]
                            ]]
                        ]],
                        ["group", "Group: Musicians", [
                            ["member", "Member: A"],
                            ["member", "Member: C"]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["This is the simple default: one Account, one System anchor, members and groups inside it, and one focused anchor context."]]
        },
        {
            title: "Multiple Top-Level Systems Plural Map",
            intro: "A person has more than one root-level System. Neither root owns the other.",
            tree: [
                ["account", "Account", [
                    ["system", "System: The Harbor", [
                        ["member", "Member: A"],
                        ["member", "Member: B"],
                        ["group", "Group: Harbor Group", [
                            ["member", "Member: A"],
                            ["member", "Member: B"]
                        ]]
                    ]],
                    ["system", "System: The Observatory", [
                        ["member", "Member: C"]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["This supports two distinct top-level Systems. Both are root anchors because neither is placed beneath another anchor."]]
        },
        {
            title: "Parent / Child Systems Plural Map",
            intro: "One System contains a smaller child System.",
            tree: [
                ["account", "Account", [
                    ["system", "System: Main House", [
                        ["member", "Member: Rowan"],
                        ["member", "Member: Tess"],
                        ["group", "Group: Main House Group", [
                            ["member", "Member: Rowan"],
                            ["member", "Member: Tess"]
                        ]],
                        ["system", "Child System: The Workshop", [
                            ["member", "Member: Kit"],
                            ["member", "Member: Lark"]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["The parent / child relationship describes structure. Access and privacy remain governed by access membership, roles, consent, and policy."]]
        },
        {
            title: "Sibling Systems Plural Map",
            intro: "Two Systems share a common relationship, but neither controls the other.",
            tree: [
                ["account", "Account", [
                    ["system", "System: Day Team (sibling->Night Team)", [
                        ["member", "Member: A"],
                        ["member", "Member: B"],
                        ["group", "Group: Day Team Group", [
                            ["member", "Member: A"],
                            ["member", "Member: B"]
                        ]]
                    ]],
                    ["system", "System: Night Team (sibling->Day Team)", [
                        ["member", "Member: C"],
                        ["member", "Member: D"]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["This is useful for Systems that see themselves as parallel, cooperative, or operationally separate."]]
        },
        {
            title: "Related Systems Plural Map",
            intro: "Two Systems are related without a parent / child placement.",
            tree: [
                ["account", "Account", [
                    ["system", "System: The Archive (related->The Harbor)", [
                        ["member", "Member: C"]
                    ]],
                    ["system", "System: The Harbor (related->The Archive)", [
                        ["member", "Member: A"],
                        ["member", "Member: B"],
                        ["group", "Group: Harbor Group", [
                            ["member", "Member: A"],
                            ["member", "Member: B"]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["This could represent shared history, partial overlap, a past structure, or a loosely connected internal organization."]]
        },
        {
            title: "Subsystem / Nested Place Plural Map",
            intro: "An internal cluster may have its own structure within a System, without requiring another System.",
            tree: [
                ["account", "Account", [
                    ["system", "System: The Harbor", [
                        ["member", "Member: Alex"],
                        ["member", "Member: Morgan"],
                        ["member", "Member: Rae"],
                        ["group", "Group: Harbor Group", [
                            ["member", "Member: Alex"],
                            ["member", "Member: Morgan"],
                            ["member", "Member: Rae"]
                        ]],
                        ["place", "Place: Morgan's Room", [
                            ["member", "Member: M1"],
                            ["member", "Member: M2"]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["A nested Place represents an internal cluster without forcing its members into a flat list or a separate System."]]
        },
        {
            title: "Evolving / Uncertain Relationship Plural Map",
            intro: "The user knows two structures are connected, and the exact relationship is still forming.",
            tree: [
                ["account", "Account", [
                    ["system", "System: North Wing (evolving, unknown)", [
                        ["member", "Member: C"],
                        ["member", "Member: D"]
                    ]],
                    ["system", "System: The Harbor", [
                        ["member", "Member: A"],
                        ["member", "Member: B"],
                        ["group", "Group: Harbor Group", [
                            ["member", "Member: A"],
                            ["member", "Member: B"]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["This gives the user a way to preserve reality-in-progress without prematurely naming it."]]
        },
        {
            title: "Archived System Plural Map",
            intro: "A System or structure still matters historically, but is no longer active.",
            tree: [
                ["account", "Account", [
                    ["system", "System: Current System", [
                        ["member", "Member: A"],
                        ["member", "Member: B"],
                        ["group", "Group: Current Group", [
                            ["member", "Member: A"],
                            ["member", "Member: B"]
                        ]]
                    ]],
                    ["system", "System: Old Map (archived)", [
                        ["member", "Member: Archive A"],
                        ["member", "Member: Archive B"],
                        ["group", "Group: Old Map Group", [
                            ["member", "Member: Archive A"],
                            ["member", "Member: Archive B"]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["This helps preserve migration meaning, old fronting records, old notes, and past organization."]]
        },
        {
            title: "Non-Tree / Graph Plural Map",
            intro: "Some Systems may have overlapping or cross-linked relationships.",
            tree: [
                ["account", "Account", [
                    ["system", "System: A (related->B)", [
                        ["member", "Member: A1"],
                        ["member", "Member: A2"],
                        ["group", "Group: A Group", [
                            ["member", "Member: A1"],
                            ["member", "Member: A2"]
                        ]]
                    ]],
                    ["system", "System: B (sibling->C)", [
                        ["member", "Member: B1"]
                    ]],
                    ["system", "System: C (associated->A)", [
                        ["member", "Member: C1"]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["Relationship examples:"], ["A --related--> B", "B --sibling--> C", "C --associated--> A", "This breaks the ordinary tree assumption. The structure becomes a graph of relationships instead of a single trunk with branches."]]
        },
        {
            title: "Group Collection of Systems Plural Map",
            intro: "A top-level Group contains members and two Systems.",
            tree: [
                ["account", "Account", [
                    ["group", "Group: Household", [
                        ["member", "Member: A"],
                        ["member", "Member: E"],
                        ["member", "Member: I"],
                        ["member", "Member: O"],
                        ["system", "System: The Harbor", [
                            ["member", "Member: W"],
                            ["member", "Member: Y"]
                        ]],
                        ["system", "System: Main House", [
                            ["member", "Member: X"],
                            ["member", "Member: Z"]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["A Group can serve as a root anchor and contain Systems without itself becoming a System."]]
        },
        {
            title: "Place Collection of Systems Plural Map",
            intro: "A top-level Place contains two Systems, one of which contains another Place.",
            tree: [
                ["account", "Account", [
                    ["place", "Place: Central Hub", [
                        ["system", "System: The Harbor", [
                            ["member", "Member: Popeye"],
                            ["member", "Member: Gilligan"]
                        ]],
                        ["system", "System: Main House", [
                            ["place", "Place: Waiting Room", [
                                ["member", "Member: Mickey"],
                                ["member", "Member: Minnie"]
                            ]]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["A Place can serve as a root anchor or appear within another anchor."]]
        },
        {
            title: "Non-System Anchors Plural Map",
            intro: "A top-level Place contains Group and Place anchors, with no Systems anywhere in the structure.",
            tree: [
                ["account", "Account", [
                    ["place", "Place: Central Hub", [
                        ["group", "Group: The Harbor", [
                            ["member", "Member: Popeye"],
                            ["member", "Member: Gilligan"]
                        ]],
                        ["group", "Group: Main House", [
                            ["place", "Place: Waiting Room", [
                                ["member", "Member: Mickey"],
                                ["member", "Member: Minnie"]
                            ]]
                        ]]
                    ]],
                    ["note", "Notes"],
                    ["history", "Front history"]
                ]]
            ],
            notes: [["Members can be organized through Groups and Places without requiring a System."]]
        }
    ];

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function createIcon(kind) {
        const svg = document.createElementNS(svgNamespace, "svg");
        svg.setAttribute("class", "plural-map-icon plural-map-icon-" + kind);
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        svg.setAttribute("focusable", "false");
        for (const [tag, attributes] of icons[kind]) {
            const shape = document.createElementNS(svgNamespace, tag);
            for (const [name, value] of Object.entries(attributes)) {
                shape.setAttribute(name, value);
            }
            svg.append(shape);
        }
        return svg;
    }

    function createTree(rows, isRoot = false) {
        const list = element("ul", isRoot ? "plural-map-root" : "");
        for (const [kind, label, children] of rows) {
            const item = element("li");
            const node = element("span", "plural-map-node");
            node.append(createIcon(kind), element("span", "plural-map-label", label));
            item.append(node);
            if (children) item.append(createTree(children));
            list.append(item);
        }
        return list;
    }

    function createParagraph(lines) {
        const paragraph = element("p");
        lines.forEach((line, index) => {
            if (index) paragraph.append(element("br"));
            paragraph.append(document.createTextNode(line));
        });
        return paragraph;
    }

    function createModel(model, index) {
        const detail = element("details", "plural-map-model");
        detail.open = index === 0;
        const summary = element("summary");
        summary.append(element("span", "plural-map-model-name", model.title));
        const body = element("div", "plural-map-model-body");
        const tree = element("div", "plural-map-tree");
        tree.append(createTree(model.tree, true));
        body.append(element("p", "", model.intro), tree);
        model.notes.forEach(lines => body.append(createParagraph(lines)));
        detail.append(summary, body);
        return detail;
    }

    function mount(container) {
        container.classList.add("plural-map-models");
        const list = element("div", "plural-map-models-list");
        list.setAttribute("aria-label", "Sample Plural Maps");
        models.forEach((model, index) => list.append(createModel(model, index)));
        container.replaceChildren(element("p", "plural-map-models-legend", legend), list);
    }

    document.querySelectorAll("[data-plural-map-models]").forEach(mount);
})();
