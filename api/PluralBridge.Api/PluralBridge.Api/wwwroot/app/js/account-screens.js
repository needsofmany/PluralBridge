window.PluralBridge = window.PluralBridge || {};

window.PluralBridge.accountScreens = (function () {

    const accountRoutes = {
        profile: renderProfileScreen,
        authentication: renderAuthenticationScreen,
        security: renderSecurityScreen,
        settings: renderSettingsScreen,
        systems: renderSystemsScreen
    };

    function getOutput() {
        return document.getElementById("appOutput");
    }

    function createElement(tagName, className, textContent) {

        const element = document.createElement(tagName);

        if (className) {
            element.className = className;
        }

        if (textContent !== undefined && textContent !== null) {
            element.textContent = textContent;
        }

        return element;
    }

    function clearOutput() {

        const output = getOutput();

        if (!output) {
            return null;
        }

        output.replaceChildren();

        return output;
    }

    function createAccountScreen(screenKey, title, introText) {

        const output = clearOutput();

        if (!output) {
            return null;
        }

        const wrapper = createElement("section", "account-screen");
        wrapper.dataset.shellScreen = screenKey;

        wrapper.appendChild(
            createElement("h2", "output-heading", title)
        );

        wrapper.appendChild(
            createElement("p", "account-screen-intro", introText)
        );

        output.appendChild(wrapper);

        return wrapper;
    }

    function createAccountCard(title, note) {

        const card = createElement("article", "account-card");

        card.appendChild(
            createElement("h3", "account-card-title", title)
        );

        card.appendChild(
            createElement("p", "account-card-note", note)
        );

        return card;
    }

    function createAccountDetailList(rows) {

        const list = createElement("dl", "account-detail-list");

        rows.forEach(function (row) {

            const item = createElement("div", "account-detail-row");
            const label = createElement("dt", null, row.label);
            const value = createElement("dd");

            if (row.isStatus) {
                value.appendChild(
                    createElement("span", "account-status-pill", row.value)
                );
            }
            else {
                value.textContent = row.value;
            }

            item.appendChild(label);
            item.appendChild(value);
            list.appendChild(item);
        });

        return list;
    }

    function createAccountActionRow(actions) {

        const row = createElement("div", "account-action-row");

        actions.forEach(function (label) {

            const button = createElement("button", "account-secondary-button", label);
            button.type = "button";
            button.disabled = true;

            row.appendChild(button);
        });

        return row;
    }

    function appendAccountCards(wrapper, cards) {

        const grid = createElement("div", "account-card-grid");

        cards.forEach(function (card) {
            grid.appendChild(card);
        });

        wrapper.appendChild(grid);
    }

    function renderProfileScreen() {
        window.PluralBridge.accountProfile.render();
    }

    function renderAuthenticationScreen() {
        window.PluralBridge.accountAuthentication.render();
    }

    function renderSecurityScreen() {
        window.PluralBridge.accountSecurity.render();
    }

    function renderSettingsScreen() {
        window.PluralBridge.accountSettings.render();
    }

    function renderSystemsScreen() {

        const wrapper =
            createAccountScreen(
                "systems",
                "System(s)",
                "Account-to-system membership, ownership, and system-selection controls live here."
            );

        if (!wrapper) {
            return;
        }

        const currentSystemCard =
            createAccountCard(
                "Current system",
                "Stable host for the selected PluralBridge system and the account boundary currently in use."
            );

        currentSystemCard.appendChild(
            createAccountDetailList([
                {
                    label: "Selected system",
                    value: "Loaded from the current account context"
                },
                {
                    label: "Role",
                    value: "Owner / administrator / member / viewer",
                    isStatus: true
                },
                {
                    label: "Boundary",
                    value: "System-scoped data remains separate from account-scoped data"
                }
            ])
        );

        currentSystemCard.appendChild(
            createAccountActionRow([
                "Switch system",
                "Manage access"
            ])
        );

        const ownershipCard =
            createAccountCard(
                "System ownership",
                "Stable host for future ownership transfer, invitations, and system-level account administration."
            );

        ownershipCard.appendChild(
            createAccountDetailList([
                {
                    label: "Owned systems",
                    value: "Loaded from account/system membership services"
                },
                {
                    label: "Invitations",
                    value: "Pending system invitations attach here"
                },
                {
                    label: "Transfer controls",
                    value: "Ownership-transfer workflow attaches here"
                }
            ])
        );

        ownershipCard.appendChild(
            createAccountActionRow([
                "Create system",
                "Review invitations"
            ])
        );

        appendAccountCards(wrapper, [
            currentSystemCard,
            ownershipCard
        ]);
    }

    function render(route) {

        const renderer = accountRoutes[route];

        if (!renderer) {
            return false;
        }

        renderer();
        return true;
    }

    return {
        render: render
    };

})();
