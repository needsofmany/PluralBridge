// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
namespace PluralBridge.Api.Tests;

public sealed class AccountProfilePreferencesBrowserTests
{
    private static DirectoryInfo RepositoryRoot()
    {
        DirectoryInfo? directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "app", "src", "js", "account-profile.js")))
            directory = directory.Parent;
        return directory ?? throw new InvalidOperationException("Repository root was not found.");
    }

    private static string ReadSource(string relativePath) =>
        File.ReadAllText(Path.Combine(RepositoryRoot().FullName, "app", "src", relativePath));

    [Fact]
    public void ProfileBrowserSourceAndHostedFilesAreIdentical()
    {
        var root = RepositoryRoot().FullName;
        foreach (var file in new[] { "js/account-profile.js", "css/account-profile.css" })
        {
            var source = File.ReadAllBytes(Path.Combine(root, "app", "src", file));
            var hosted = File.ReadAllBytes(Path.Combine(root, "api", "PluralBridge.Api", "PluralBridge.Api", "wwwroot", "app", file));
            Assert.Equal(source, hosted);
        }
    }

    [Fact]
    public void SettingsReadsAllLivePreferencesAndPresentsEditableRows()
    {
        var profile = ReadSource("js/account-profile.js");
        var settings = ReadSource("js/account-settings.js");
        Assert.Contains("verification.textContent = profile.isEmailVerified ?", profile, StringComparison.Ordinal);
        Assert.Contains("const preferenceKeys = [\"languageCode\", \"appearance\", \"timeZoneId\", \"showArchivedMembers\"]", settings, StringComparison.Ordinal);
        Assert.Contains("preferenceKeys.forEach(key => {", settings, StringComparison.Ordinal);
        Assert.Contains("savedProfile[key] = account[key];", settings, StringComparison.Ordinal);
        Assert.Contains("draftProfile[key] = account[key];", settings, StringComparison.Ordinal);
        Assert.Contains("preferences.acceptProfile(account);", settings, StringComparison.Ordinal);
        Assert.Contains("row(preferences, \"languageCode\", \"Language\"", settings, StringComparison.Ordinal);
        Assert.Contains("row(preferences, \"appearance\", \"Appearance\"", settings, StringComparison.Ordinal);
        Assert.Contains("row(preferences, \"timeZoneId\", \"Timezone\"", settings, StringComparison.Ordinal);
        Assert.Contains("row(application, \"showArchivedMembers\", \"Archived members\"", settings, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Preferences\", preferences)", settings, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Application\", application)", settings, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Application\", application), actions, saveStatus", settings, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Danger Zone\", deleteCard)", profile, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Profile details\", fields), dangerZone, actions, saveStatus", profile, StringComparison.Ordinal);
        Assert.DoesNotContain("makeGroup(\"Preferences\"", profile, StringComparison.Ordinal);

        var shell = ReadSource("js/shell.js");
        var members = ReadSource("js/legacy-app.js");
        var memberCss = ReadSource("css/members.css");
        Assert.Contains("setAccountArchivedMemberVisibility(account?.showArchivedMembers);", shell, StringComparison.Ordinal);
        Assert.Contains("if (version === accountProfileVersion) updateAccountProfile(account);", shell, StringComparison.Ordinal);
        Assert.Contains("window.PluralBridge.shell?.updateAccountProfile?.(account);", settings, StringComparison.Ordinal);
        Assert.Contains("window.PluralBridge.shell?.updateAccountProfile?.(result);", settings, StringComparison.Ordinal);
        Assert.Contains("const next = value === true;", members, StringComparison.Ordinal);
        Assert.Contains("showArchivedMembers = next;", members, StringComparison.Ordinal);
        Assert.Contains("document.querySelectorAll(\".member-scroll-list\").forEach(applyArchivedMemberVisibility);", members, StringComparison.Ordinal);
        Assert.Contains("applyArchivedMemberVisibility(memberScrollList);", members, StringComparison.Ordinal);
        Assert.Contains("memberList.classList.toggle(\"hide-archived-members\", !showArchivedMembers);", members, StringComparison.Ordinal);
        Assert.Contains(".member-scroll-list.hide-archived-members .member-card.is-archived:not(.is-selected-member-card)", memberCss, StringComparison.Ordinal);
        Assert.DoesNotContain("pb.members.showArchivedMembers", members, StringComparison.Ordinal);
        Assert.DoesNotContain("createMembersSettingsButton", members, StringComparison.Ordinal);
    }

    [Fact]
    public void DangerZoneIsPresentWithoutDeletionFunctionality()
    {
        var source = ReadSource("js/account-profile.js");
        Assert.Contains("createElement(\"strong\", \"\", \"Delete your profile\")", source, StringComparison.Ordinal);
        Assert.Contains("createElement(\"button\", \"account-profile-delete-user\", \"Delete user\")", source, StringComparison.Ordinal);
        Assert.Contains("deleteUser.disabled = true;", source, StringComparison.Ordinal);
        Assert.Contains("deleteDescription.textContent = \"Permanently delete the user \" + (profile.email", source, StringComparison.Ordinal);
        Assert.DoesNotContain("deleteUser.addEventListener", source, StringComparison.Ordinal);
        Assert.DoesNotContain("method: \"DELETE\"", source, StringComparison.Ordinal);
    }

    [Fact]
    public void ProfileAndSettingsSavesPreserveOmittedFieldsAndCancelDraft()
    {
        var profile = ReadSource("js/account-profile.js");
        var settings = ReadSource("js/account-settings.js");

        Assert.Contains("[\"displayName\", \"pronouns\", \"description\"].forEach", profile, StringComparison.Ordinal);
        Assert.Contains("if (savedProfile[key] !== draftProfile[key]) payload[key] = draftProfile[key];", profile, StringComparison.Ordinal);
        Assert.Contains("const nextSaved = profileFromResponse(response);", profile, StringComparison.Ordinal);
        Assert.Contains("draftProfile = { ...savedProfile };", profile, StringComparison.Ordinal);
        Assert.Contains("paintProfile();", profile, StringComparison.Ordinal);
        Assert.Contains("method: \"PUT\"", profile, StringComparison.Ordinal);
        Assert.DoesNotContain("payload.isEmailVerified", profile, StringComparison.Ordinal);

        Assert.Contains("function dirty(key) { return draftProfile[key] !== savedProfile[key]; }", settings, StringComparison.Ordinal);
        Assert.Contains("preferenceKeys.forEach(key => { if (dirty(key)) payload[key] = draftProfile[key]; });", settings, StringComparison.Ordinal);
        Assert.Contains("value => value === \"true\"", settings, StringComparison.Ordinal);
        Assert.Contains("preferenceKeys.forEach(key => { draftProfile[key] = savedProfile[key]; });", settings, StringComparison.Ordinal);
        Assert.Contains("acceptProfile(result);", settings, StringComparison.Ordinal);
        Assert.Contains("window.PluralBridge.theme.set(effectiveTheme);", settings, StringComparison.Ordinal);
        Assert.Contains("listeners.slice().forEach(function (listener) {", ReadSource("js/bootstrap.js"), StringComparison.Ordinal);
        Assert.Contains("window.PluralBridge.theme.subscribe(function () {", ReadSource("js/member-toolbar.js"), StringComparison.Ordinal);
        Assert.Contains("paint();", settings, StringComparison.Ordinal);
        Assert.Contains("method: \"PUT\"", settings, StringComparison.Ordinal);
        Assert.DoesNotContain("payload.isEmailVerified", settings, StringComparison.Ordinal);
    }
}
