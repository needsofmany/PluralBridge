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
    public void ProfileReadsAllLivePreferencesAndPresentsEditableRows()
    {
        var source = ReadSource("js/account-profile.js");
        Assert.Contains("verification.textContent = profile.isEmailVerified ?", source, StringComparison.Ordinal);
        foreach (var name in new[] { "languageCode", "appearance", "timeZoneId", "showArchivedMembers" })
            Assert.Contains(name + ": account." + name, source, StringComparison.Ordinal);
        Assert.Contains("makePreferenceRow(preferences, \"languageCode\", \"Language\"", source, StringComparison.Ordinal);
        Assert.Contains("makePreferenceRow(preferences, \"appearance\", \"Appearance\"", source, StringComparison.Ordinal);
        Assert.Contains("makePreferenceRow(preferences, \"timeZoneId\", \"Timezone\"", source, StringComparison.Ordinal);
        Assert.Contains("makePreferenceRow(application, \"showArchivedMembers\", \"Archived members\"", source, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Preferences\", preferences)", source, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Application\", application)", source, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Danger Zone\", deleteCard)", source, StringComparison.Ordinal);
        Assert.Contains("makeGroup(\"Application\", application), dangerZone, actions, saveStatus", source, StringComparison.Ordinal);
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
    public void ProfileSavePreservesOmittedFieldsAndCancelsDraft()
    {
        var source = ReadSource("js/account-profile.js");
        Assert.Contains("[\"displayName\", \"pronouns\", \"description\", ...preferenceKeys]", source, StringComparison.Ordinal);
        Assert.Contains("if (savedProfile[key] !== draftProfile[key]) payload[key] = draftProfile[key];", source, StringComparison.Ordinal);
        Assert.Contains("value => value === \"true\"", source, StringComparison.Ordinal);
        Assert.Contains("const nextSaved = profileFromResponse(response);", source, StringComparison.Ordinal);
        Assert.Contains("draftProfile = { ...savedProfile };", source, StringComparison.Ordinal);
        Assert.Contains("paintPreferences();", source, StringComparison.Ordinal);
        Assert.Contains("method: \"PUT\"", source, StringComparison.Ordinal);
        Assert.DoesNotContain("payload.isEmailVerified", source, StringComparison.Ordinal);
    }
}
