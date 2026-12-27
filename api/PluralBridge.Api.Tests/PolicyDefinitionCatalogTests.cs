// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests;

public sealed class PolicyDefinitionCatalogTests
{
    private static ScopedCustomField Global(byte type, string name) =>
        new(Guid.NewGuid(), type, name, null, 1, null, null, null);

    private static readonly ScopedCustomField[] Visibility = [
        Global(3, "Not set"), Global(3, "Inherit"), Global(3, "Explicit"),
        Global(3, "Only you"), Global(3, "Trusted friends"), Global(3, "All friends"),
        Global(3, "Selected people"), Global(3, "Archive"), Global(3, "Restore")];
    private static readonly ScopedCustomField[] Permissions = [
        Global(4, "Not set"), Global(4, "Inherit"), Global(4, "Explicit"),
        Global(4, "Viewer"), Global(4, "Editor"), Global(4, "Manager"), Global(4, "Owner")];

    private static PolicyDefinitionCatalog Catalog(
        IReadOnlyList<ScopedCustomField>? visibility = null,
        IReadOnlyList<ScopedCustomField>? permissions = null) =>
        new((type, _) => Task.FromResult(type == 3 ? visibility ?? Visibility : permissions ?? Permissions));

    [Fact]
    public async Task ExistingValuesAreAccepted()
    {
        var catalog = Catalog();
        foreach (var id in new[] { 1, 2, 3 })
            foreach (var code in new[] { "viewer", "editor", "manager", "owner" })
                Assert.Null(await catalog.ValidateAsync("explicit", id, "explicit", code, default));
        foreach (var mode in new[] { "unset", "inherit" })
            Assert.Null(await catalog.ValidateAsync(mode, null, mode, null, default));
    }

    [Fact]
    public async Task SelectedPeopleAndUnknownVisibilityRemainRejected()
    {
        var catalog = Catalog();
        foreach (var id in new int?[] { null, 0, 4, 5, -1 })
            Assert.Equal("Invalid visibility policy.", await catalog.ValidateAsync("explicit", id, null, null, default));
    }

    [Fact]
    public async Task CustomPermissionAndAlternateRoleSpellingRemainRejected()
    {
        var catalog = Catalog();
        foreach (var code in new string?[] { null, "", "Owner", "administrator", "custom:" + Guid.NewGuid() })
            Assert.Equal("Invalid permission policy.", await catalog.ValidateAsync(null, null, "explicit", code, default));
    }

    [Fact]
    public async Task InvalidModesAndExtraneousValuesAreRejected()
    {
        var catalog = Catalog();
        Assert.Equal("Invalid visibility policy.", await catalog.ValidateAsync("archive", null, null, null, default));
        Assert.Equal("Invalid visibility policy.", await catalog.ValidateAsync("inherit", 1, null, null, default));
        Assert.Equal("Invalid visibility policy.", await catalog.ValidateAsync(null, 2, null, null, default));
        Assert.Equal("Invalid permission policy.", await catalog.ValidateAsync(null, null, "unset", "owner", default));
        Assert.Equal("Invalid permission policy.", await catalog.ValidateAsync(null, null, null, "owner", default));
        Assert.Equal("Invalid permission policy.", await catalog.ValidateAsync(null, null, "unknown", null, default));
    }

    [Fact]
    public async Task MissingGlobalDefinitionRejectsOtherwiseValidPolicy()
    {
        var catalog = Catalog(Visibility.Where(x => x.FieldName != "Only you").ToArray(),
            Permissions.Where(x => x.FieldName != "Owner").ToArray());
        Assert.Equal("The selected visibility definition is unavailable.",
            await catalog.ValidateAsync("explicit", 1, null, null, default));
        Assert.Equal("The selected permission definition is unavailable.",
            await catalog.ValidateAsync(null, null, "explicit", "owner", default));
        Assert.Null(await catalog.ValidateAsync("explicit", 2, "explicit", "editor", default));
    }

    [Fact]
    public async Task ScopedAndWrongTypeRowsCannotReplaceAGlobalRole()
    {
        var wrongType = Global(3, "Owner");
        var scoped = Global(4, "Owner") with { AccountId = Guid.NewGuid(), ObjectId = Guid.NewGuid(), ObjectType = "member" };
        var catalog = Catalog(permissions: [Global(4, "Explicit"), wrongType, scoped]);
        Assert.Equal("The selected permission definition is unavailable.",
            await catalog.ValidateAsync(null, null, "explicit", "owner", default));
    }

    [Fact]
    public async Task DuplicateGlobalDefinitionsAreRejected()
    {
        var catalog = Catalog(permissions: [.. Permissions, Global(4, "OWNER")]);
        Assert.Equal("The selected permission definition is unavailable.",
            await catalog.ValidateAsync(null, null, "explicit", "owner", default));
    }

    [Fact]
    public async Task ModeDefinitionMustExist()
    {
        var catalog = Catalog(permissions: Permissions.Where(x => x.FieldName != "Explicit").ToArray());
        Assert.Equal("The selected permission definition is unavailable.",
            await catalog.ValidateAsync(null, null, "explicit", "owner", default));
        Assert.Null(await catalog.ValidateAsync(null, null, "inherit", null, default));
    }

    [Fact]
    public async Task OmittedPolicyDoesNotReadCatalogAndSingleSideRemainsIndependent()
    {
        var calls = new List<byte>();
        var catalog = new PolicyDefinitionCatalog((type, _) =>
        {
            calls.Add(type);
            return Task.FromResult<IReadOnlyList<ScopedCustomField>>(type == 3 ? Visibility : Permissions);
        });
        Assert.Null(await catalog.ValidateAsync(null, null, null, null, default));
        Assert.Empty(calls);
        Assert.Null(await catalog.ValidateAsync("inherit", null, null, null, default));
        Assert.Equal(new byte[] { 3 }, calls);
        Assert.Null(await catalog.ValidateAsync(null, null, "unset", null, default));
        Assert.Equal(new byte[] { 3, 4 }, calls);
    }

    [Fact]
    public async Task BatchSharesCatalogOnlyWithinOneTransactionInstance()
    {
        int reads = 0;
        var catalog = new PolicyDefinitionCatalog((type, _) =>
        {
            reads++;
            return Task.FromResult<IReadOnlyList<ScopedCustomField>>(type == 3 ? Visibility : Permissions);
        });
        for (int i=0; i<5; i++)
            Assert.Null(await catalog.ValidateAsync("explicit", 1, "explicit", "viewer", default));
        Assert.Equal(2, reads);
    }

    [Fact]
    public async Task ReadFailureFailsClosed()
    {
        var catalog = new PolicyDefinitionCatalog((_, _) => throw new InvalidOperationException("Database unavailable"));
        await Assert.ThrowsAsync<InvalidOperationException>(() => catalog.ValidateAsync("inherit", null, null, null, default));
    }

    [Fact]
    public async Task CancellationIsPreserved()
    {
        using var source = new CancellationTokenSource();
        source.Cancel();
        var catalog = new PolicyDefinitionCatalog((_, _) => throw new InvalidOperationException("Unexpected read"));
        await Assert.ThrowsAnyAsync<OperationCanceledException>(() => catalog.ValidateAsync("inherit", null, null, null, source.Token));
    }
}
