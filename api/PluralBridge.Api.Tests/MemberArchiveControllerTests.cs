// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests;

public sealed class MemberArchiveControllerTests
{
    [Theory]
    [InlineData("system", true)]
    [InlineData("group", false)]
    [InlineData("place", true)]
    public void ValidArchiveAndRestoreRequests(string type, bool archived)
    {
        var anchor = Guid.NewGuid();
        var request = new MemberArchiveRequest(Guid.NewGuid(), type, anchor, type + ":" + anchor.ToString("D"), archived);
        Assert.True(MemberArchiveController.IsValid(Guid.NewGuid(), request));
    }

    [Fact]
    public void ArchiveStateMustBeExplicit()
    {
        var anchor = Guid.NewGuid();
        var request = new MemberArchiveRequest(Guid.NewGuid(), "group", anchor, "group:" + anchor.ToString("D"), null);
        Assert.False(MemberArchiveController.IsValid(Guid.NewGuid(), request));
    }

    [Fact]
    public void ArchiveRequiresAValidBranchAndMember()
    {
        var anchor = Guid.NewGuid();
        var request = new MemberArchiveRequest(Guid.NewGuid(), "group", anchor, "group:" + Guid.NewGuid(), true);
        Assert.False(MemberArchiveController.IsValid(Guid.NewGuid(), request));
        Assert.False(MemberArchiveController.IsValid(Guid.Empty, request with { Branch = "group:" + anchor.ToString("D") }));
    }
}
