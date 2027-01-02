/* Shared catalog: format names and capability statuses are maintained here.
   Synthetic fixtures, application imports and application exports are separate
   capabilities. An initial-release target is not a completed importer. */
(function () {
    "use strict";

    const formats = [
        { name: "PluralBridge", synthetic: "implemented", import: "tbd", export: "planned" },
        { name: "Simply Plural", synthetic: "implemented", import: "initial", export: "tbd" },
        { name: "PluralKit", synthetic: "implemented", import: "initial", export: "tbd" },
        { name: "PluralPort", synthetic: "implemented", import: "initial", export: "tbd" },
        { name: "BerryTree", synthetic: "planned", import: "planned", export: "tbd" },
        { name: "InteriPlural", synthetic: "planned", import: "planned", export: "tbd" },
        { name: "Ourcana", synthetic: "planned", import: "planned", export: "tbd" },
        { name: "Simply Plural internal database", synthetic: "planned", import: "planned", export: "recovery-source" },
        { name: "Octocon", synthetic: "planned", import: "planned", export: "tbd" },
        { name: "Plural Star", synthetic: "planned", import: "planned", export: "tbd" }
    ];

    const labels = {
        implemented: "Implemented",
        initial: "Initial release target",
        planned: "Planned",
        tbd: "Scope TBD",
        "recovery-source": "Recovery source only"
    };

    const columns = {
        synthetic: "Synthetic Data Generation",
        import: "PluralBridge Import",
        export: "PluralBridge Export"
    };

    function element(tag, className, text) {
        const node = document.createElement(tag);
        if (className) node.className = className;
        if (text !== undefined) node.textContent = text;
        return node;
    }

    function formatStatus(status) {
        return element("span", "data-format-badge data-format-" + status, labels[status]);
    }

    function renderTable(root, capabilities) {
        const wrap = element("div", "data-format-table-wrap");
        const table = element("table", "data-format-table");
        const thead = element("thead");
        const header = element("tr");
        const tbody = element("tbody");
        table.setAttribute("aria-label", capabilities.map(key => columns[key]).join(" and "));
        ["Application / Data Format", ...capabilities.map(key => columns[key])].forEach(label => {
            const cell = element("th", "", label);
            cell.scope = "col";
            header.appendChild(cell);
        });
        thead.appendChild(header);
        formats.forEach(format => {
            const row = element("tr");
            const name = element("th", "", format.name);
            name.scope = "row";
            row.appendChild(name);
            capabilities.forEach(key => {
                const cell = element("td");
                cell.appendChild(formatStatus(format[key]));
                row.appendChild(cell);
            });
            tbody.appendChild(row);
        });
        table.append(thead, tbody);
        wrap.appendChild(table);
        root.appendChild(wrap);
    }

    function renderImportSummary(root) {
        const groups = [
            { status: "initial", label: "Initial release import targets" },
            { status: "planned", label: "Additional planned import and recovery formats" },
            { status: "implemented", label: "Implemented imports" }
        ];
        groups.forEach(group => {
            const names = formats.filter(format => format.import === group.status).map(format => format.name);
            if (!names.length) return;
            const paragraph = element("p", "data-format-summary");
            paragraph.append(
                element("strong", "", group.label + ": "),
                document.createTextNode(names.join(", ") + ".")
            );
            root.appendChild(paragraph);
        });
    }

    const renderers = {
        "import-summary": renderImportSummary,
        migration: root => renderTable(root, ["import", "export"]),
        synthetic: root => renderTable(root, ["synthetic"])
    };

    function renderAll() {
        document.querySelectorAll("[data-format-view]").forEach(root => {
            const render = renderers[root.dataset.formatView];
            if (render) {
                root.replaceChildren();
                render(root);
            }
        });
    }

    if (document.readyState === "loading") {
        document.addEventListener("DOMContentLoaded", renderAll, { once: true });
    } else {
        renderAll();
    }
})();
