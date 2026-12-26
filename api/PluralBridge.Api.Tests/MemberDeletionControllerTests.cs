// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests;

public sealed class MemberDeletionControllerTests
{
    [Theory]
    [InlineData("system")]
    [InlineData("group")]
    [InlineData("place")]
    public void ValidSelectedAnchorIsAccepted(string type)
    {
        var id = Guid.NewGuid();
        var request = new MemberDeletionRequest(Guid.NewGuid(), type, id, type + ":" + id.ToString("D"));
        Assert.True(MemberDeletionController.IsValid(Guid.NewGuid(), request));
    }

    [Fact]
    public void MissingOrMismatchedBranchIsRejected()
    {
        var request = new MemberDeletionRequest(Guid.NewGuid(), "group", Guid.NewGuid(), null);
        Assert.False(MemberDeletionController.IsValid(Guid.NewGuid(), request));
        Assert.False(MemberDeletionController.IsValid(Guid.NewGuid(), request with { Branch = "group:" + Guid.NewGuid() }));
        Assert.False(MemberDeletionController.IsValid(Guid.Empty, request));
    }

    [Fact]
    public void AuthorizationFailureCannotBeReportedAsSuccess()
    {
        Assert.Equal(403, MemberDeletionController.MapFailure(51014).Status);
        Assert.Equal(403, MemberDeletionController.MapFailure(51403).Status);
        Assert.Equal(404, MemberDeletionController.MapFailure(51404).Status);
        Assert.Equal(500, MemberDeletionController.MapFailure(547).Status);
    }
}
