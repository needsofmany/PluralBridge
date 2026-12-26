// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
/** Shared display-time conversion for account-owned timestamp views. UTC remains the wire format. */
window.PluralBridge = window.PluralBridge || {};
window.PluralBridge.accountTimeZone = (function () {
    let timeZone = "UTC";
    const bindings = new Set();

    function normalize(value) {
        if (typeof value !== "string" || !value.trim()) return "UTC";
        try {
            new Intl.DateTimeFormat(undefined, { timeZone: value });
            return value;
        } catch (error) {
            return "UTC";
        }
    }

    function format(date) {
        return date.toLocaleString(undefined, { timeZone });
    }

    function set(value) {
        const next = normalize(value);
        if (timeZone === next) return;
        timeZone = next;
        bindings.forEach(function (binding) {
            if (!binding.element.isConnected) {
                bindings.delete(binding);
                return;
            }
            binding.render();
        });
    }

    function bind(element, getText) {
        const binding = {
            element,
            render: function () { element.textContent = getText(); }
        };
        binding.render();
        bindings.add(binding);
    }

    /** Keeps the Security page's two-line date/time layout in the selected account timezone. */
    function formatParts(date) {
        if (!(date instanceof Date) || !Number.isFinite(date.getTime())) {
            return { date: "Unknown", time: "" };
        }
        const parts = new Intl.DateTimeFormat("en-US", {
            timeZone, year: "numeric", month: "2-digit", day: "2-digit",
            hour: "2-digit", minute: "2-digit", second: "2-digit",
            hourCycle: "h23", timeZoneName: "short"
        }).formatToParts(date);
        const value = name => parts.find(part => part.type === name)?.value || "";
        return {
            date: value("year") + "-" + value("month") + "-" + value("day"),
            time: value("hour") + ":" + value("minute") + ":" + value("second")
                + (value("timeZoneName") ? " " + value("timeZoneName") : "")
        };
    }

    return { format, formatParts, set, bind, get: function () { return timeZone; } };
})();
