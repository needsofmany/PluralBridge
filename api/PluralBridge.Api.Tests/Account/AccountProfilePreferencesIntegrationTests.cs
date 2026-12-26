// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Mvc.Testing;
using PluralBridge.Api.Account;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests.Account;

[Collection(AccountTestGlobals.Collections.AccountDatabase)]
public sealed class AccountProfilePreferencesIntegrationTests
{
    private const string Route = "/api/me/profile";

    [Fact]
    public async Task ProfilePreferences_RoundTripIsolationAndPartialSave()
    {
        await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
        try
        {
            await using var factory = AccountTestHost.CreateFactory();
            using var first = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
            using var second = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
            using var unauthorizedRead = await first.GetAsync(Route);
            using var unauthorizedSave = await first.PutAsJsonAsync(Route, new { appearance = "dark" });
            Assert.Equal(HttpStatusCode.Unauthorized, unauthorizedRead.StatusCode);
            Assert.Equal(HttpStatusCode.Unauthorized, unauthorizedSave.StatusCode);
            var firstId = await RegisterLoginAsync(first, "preferences_a");
            var secondId = await RegisterLoginAsync(second, "preferences_b");
            Assert.NotEqual(firstId, secondId);

            var blank = await ReadAsync(first);
            Assert.Equal(firstId, blank.AccountId);
            Assert.True(blank.IsEmailVerified);
            Assert.Equal("en", blank.LanguageCode);
            Assert.Equal("system", blank.Appearance);
            Assert.Equal("UTC", blank.TimeZoneId);
            Assert.False(blank.ShowArchivedMembers);

            var saved = await SaveAsync(first, new { languageCode = "es", appearance = "light", timeZoneId = "America/Los_Angeles", showArchivedMembers = true, pronouns = "they/them" });
            Assert.Equal(firstId, saved.AccountId);
            Assert.True(saved.IsEmailVerified);
            Assert.Equal("they/them", saved.Pronouns);
            Assert.Equal("es", saved.LanguageCode);
            Assert.Equal("light", saved.Appearance);
            Assert.Equal("America/Los_Angeles", saved.TimeZoneId);
            Assert.True(saved.ShowArchivedMembers);

            var reloaded = await ReadAsync(first);
            Assert.Equal(saved, reloaded);
            var hidden = await SaveAsync(first, new { showArchivedMembers = false });
            Assert.False(hidden.ShowArchivedMembers);
            Assert.Equal(saved with { ShowArchivedMembers = false }, hidden);

            var changedProfile = await SaveAsync(first, new { description = "Updated profile only" });
            Assert.Equal(hidden with { Description = "Updated profile only" }, changedProfile);
            using var bad = await first.PutAsJsonAsync(Route, new { appearance = "sepia" });
            Assert.Equal(HttpStatusCode.BadRequest, bad.StatusCode);
            Assert.Equal(changedProfile, await ReadAsync(first));

            // An account ID or verification flag supplied by a caller is not a writable field.
            var secondSaved = await SaveAsync(second, new { accountId = firstId, isEmailVerified = false, appearance = "dark" });
            Assert.Equal(secondId, secondSaved.AccountId);
            Assert.True(secondSaved.IsEmailVerified);
            Assert.Equal("dark", secondSaved.Appearance);
            Assert.Equal("en", secondSaved.LanguageCode);
            Assert.Equal("UTC", secondSaved.TimeZoneId);
            Assert.False(secondSaved.ShowArchivedMembers);
            Assert.Equal(changedProfile, await ReadAsync(first));
        }
        finally
        {
            await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
        }
    }

    private static async Task<Guid> RegisterLoginAsync(HttpClient client, string segment)
    {
        var username = AccountTestGlobals.TestAccounts.UsernamePrefix + segment + "_" + Guid.NewGuid().ToString("N");
        var email = username + "@" + AccountTestGlobals.TestAccounts.EmailDomain;
        using var registration = await client.PostAsJsonAsync(AccountTestGlobals.Routes.Register,
            new RegisterAccountRequest(username, email, "Runtime profile preferences", AccountTestGlobals.TestAccounts.DefaultPassword));
        Assert.True(registration.IsSuccessStatusCode, await registration.Content.ReadAsStringAsync());
        var account = await AccountTestDatabase.ReadAccountStateAsync(username);
        Assert.NotNull(account);
        await AccountTestDatabase.ActivateRuntimeTestAccountAsync(account.AccountId);
        using var login = await client.PostAsJsonAsync(AccountTestGlobals.Routes.Login,
            new LoginRequest(email, AccountTestGlobals.TestAccounts.DefaultPassword));
        Assert.True(login.IsSuccessStatusCode, await login.Content.ReadAsStringAsync());
        return account.AccountId;
    }

    private static async Task<AccountProfileResponse> ReadAsync(HttpClient client)
    {
        using var response = await client.GetAsync(Route);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<AccountProfileResponse>() ?? throw new InvalidOperationException("Profile response is missing.");
    }

    private static async Task<AccountProfileResponse> SaveAsync(HttpClient client, object value)
    {
        using var response = await client.PutAsJsonAsync(Route, value);
        Assert.True(response.IsSuccessStatusCode, await response.Content.ReadAsStringAsync());
        return await response.Content.ReadFromJsonAsync<AccountProfileResponse>() ?? throw new InvalidOperationException("Profile response is missing.");
    }
}
