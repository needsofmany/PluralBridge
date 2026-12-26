// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Extensions.Logging.Abstractions;
using PluralBridge.Api.Controllers;
using PluralBridge.Api.Notes;

namespace PluralBridge.Api.Tests;

/// <summary>Pure Notes contract/controller checks. The injected gateway never opens a database.</summary>
public sealed class MemberNotesTests
{
    private static readonly Guid Member = Guid.Parse("11111111-1111-4111-8111-111111111111");
    private static readonly Guid Anchor = Guid.Parse("22222222-2222-4222-8222-222222222222");
    private static readonly Guid Note = Guid.Parse("33333333-3333-4333-8333-333333333333");
    private static readonly MemberNotesAnchor Context = new("group", Anchor, "Home", "group:" + Anchor);
    private static MemberNote Saved => new(Note, "Title", "**Body**", true, null, new DateTime(2026, 12, 14), null);
    private static MemberNoteSaveRequest Request => new(Context.AnchorObjectType, Context.AnchorObjectId,
        Context.AnchorName, Context.Branch, "Title", "**Body**", Saved.Revision);
    private static MemberNoteDeleteRequest DeleteRequest => new(Context.AnchorObjectType, Context.AnchorObjectId,
        Context.AnchorName, Context.Branch, Saved.Revision);
    private sealed class Gateway : IMemberNotesGateway
    {
        public int Calls;
        public Exception? Failure;
        public Guid? SeenId;
        public string? SeenTitle;
        public Guid SeenMember;
        public MemberNotesAnchor? SeenAnchor;
        public string? SeenRevision;
        public Task<IReadOnlyList<MemberNote>> ReadAsync(ClaimsPrincipal user, Guid memberId, MemberNotesAnchor anchor, CancellationToken cancellationToken)
        {
            Calls++;
            if (Failure is not null) throw Failure;
            return Task.FromResult<IReadOnlyList<MemberNote>>([Saved]);
        }
        public Task<MemberNote> SaveAsync(ClaimsPrincipal user, Guid memberId, Guid? noteId, MemberNotesAnchor anchor,
            string title, string body, string? expectedRevision, CancellationToken cancellationToken)
        {
            Calls++; SeenId = noteId; SeenTitle = title;
            if (Failure is not null) throw Failure;
            return Task.FromResult(Saved);
        }
        public Task DeleteAsync(ClaimsPrincipal user, Guid memberId, Guid noteId, MemberNotesAnchor anchor,
            string expectedRevision, CancellationToken cancellationToken)
        {
            Calls++; SeenId = noteId; SeenMember = memberId; SeenAnchor = anchor; SeenRevision = expectedRevision;
            if (Failure is not null) throw Failure;
            return Task.CompletedTask;
        }
    }
    private static MemberNotesController Controller(Gateway gateway) => new(gateway, NullLogger<MemberNotesController>.Instance)
    {
        ControllerContext = new() { HttpContext = new DefaultHttpContext() }
    };
    [Fact] public void EndpointRequiresAuthentication()
        => Assert.NotEmpty(typeof(MemberNotesController).GetCustomAttributes(typeof(AuthorizeAttribute), true));
    [Theory]
    [InlineData(null, "Body")]
    [InlineData(" ", "Body")]
    [InlineData("Title", null)]
    [InlineData("Title", " \n ")]
    public async Task IncompleteNotesAreRejectedBeforeGateway(string? title, string? body)
    {
        var gateway = new Gateway();
        Assert.IsType<BadRequestObjectResult>(await Controller(gateway).Create(Member, Request with { Title = title, Body = body }, default));
        Assert.Equal(0, gateway.Calls);
    }
    [Fact] public async Task SchemaTitleLimitIsEnforcedBeforeGateway()
    {
        var gateway = new Gateway();
        Assert.IsType<BadRequestObjectResult>(await Controller(gateway).Create(Member, Request with { Title = new string('x', 511) }, default));
        Assert.Equal(0, gateway.Calls);
        Assert.IsType<OkObjectResult>(await Controller(gateway).Create(Member, Request with { Title = new string('x', 510) }, default));
    }
    [Fact] public async Task WrongBranchIsRejectedBeforeGateway()
    {
        var gateway = new Gateway();
        Assert.IsType<BadRequestObjectResult>(await Controller(gateway).Create(Member, Request with { Branch = "system:" + Guid.NewGuid() }, default));
        Assert.Equal(0, gateway.Calls);
    }
    [Fact] public async Task UpdateRequiresLoadedRevision()
    {
        var gateway = new Gateway();
        Assert.IsType<BadRequestObjectResult>(await Controller(gateway).Update(Member, Note, Request with { ExpectedRevision = null }, default));
        Assert.Equal(0, gateway.Calls);
    }
    [Fact] public async Task CreateAndUpdateKeepTheirIdentities()
    {
        var gateway = new Gateway(); var controller = Controller(gateway);
        Assert.IsType<OkObjectResult>(await controller.Create(Member, Request with { Title = "  Trim me  " }, default));
        Assert.Null(gateway.SeenId); Assert.Equal("Trim me", gateway.SeenTitle);
        Assert.IsType<OkObjectResult>(await controller.Update(Member, Note, Request, default));
        Assert.Equal(Note, gateway.SeenId);
    }
    [Theory] [InlineData(401)] [InlineData(403)] [InlineData(404)] [InlineData(409)]
    public async Task GatewayRejectionsAreNotReportedAsSuccess(int status)
    {
        var gateway = new Gateway { Failure = new MemberNotesException(status, "Denied") };
        var result = Assert.IsType<ObjectResult>(await Controller(gateway).Update(Member, Note, Request, default));
        Assert.Equal(status, result.StatusCode);
    }
    [Fact] public async Task ReadReturnsStoredNotes()
    {
        var gateway = new Gateway();
        var result = Assert.IsType<OkObjectResult>(await Controller(gateway).Get(Member, Context.AnchorObjectType, Anchor, Context.AnchorName, Context.Branch, default));
        Assert.Contains(Saved.Revision, System.Text.Json.JsonSerializer.Serialize(result.Value));
    }
    [Fact] public void RevisionDetectsChangesWithinTheSameMillisecond()
    {
        Assert.NotEqual(Saved.Revision, (Saved with { Body = "Changed" }).Revision);
        Assert.NotEqual(Saved.Revision, (Saved with { IsArchived = true }).Revision);
        Assert.Equal(Saved.Revision, (Saved with { }).Revision);
    }
    [Fact] public void ReadRequiresValidBranchMatchingAnchorAndReturnedMember()
    {
        var profile = new AnchorMemberProfile(Member, "Member", null, null, null, null, null, null, false);
        var bundle = new AnchorProfileBundle([profile], true, [new("group", Anchor, null, null, null, null)], [], [], []);
        Assert.True(SqlMemberNotesGateway.CanRead(bundle, Member, Context));
        Assert.False(SqlMemberNotesGateway.CanRead(bundle with { BranchValid = false }, Member, Context));
        Assert.False(SqlMemberNotesGateway.CanRead(bundle with { Profiles = [] }, Member, Context));
        Assert.False(SqlMemberNotesGateway.CanRead(bundle with { BranchAnchors = [] }, Member, Context));
        Assert.False(SqlMemberNotesGateway.CanRead(bundle, Guid.NewGuid(), Context));
    }
    [Fact] public async Task DeleteUsesMemberNoteAnchorAndLoadedRevision()
    {
        var gateway = new Gateway();
        Assert.IsType<NoContentResult>(await Controller(gateway).Delete(Member, Note, DeleteRequest, default));
        Assert.Equal(1, gateway.Calls);
        Assert.Equal(Member, gateway.SeenMember);
        Assert.Equal(Note, gateway.SeenId);
        Assert.Equal(Context, gateway.SeenAnchor);
        Assert.Equal(Saved.Revision, gateway.SeenRevision);
    }
    [Theory] [InlineData(null)] [InlineData("")] [InlineData("invalid")]
    public async Task DeleteRequiresLoadedRevision(string? revision)
    {
        var gateway = new Gateway();
        Assert.IsType<BadRequestObjectResult>(await Controller(gateway).Delete(Member, Note,
            DeleteRequest with { ExpectedRevision = revision }, default));
        Assert.Equal(0, gateway.Calls);
    }
    [Fact] public async Task DeleteRejectsInvalidIdentityAndBranchBeforeGateway()
    {
        var gateway = new Gateway(); var controller = Controller(gateway);
        Assert.IsType<BadRequestObjectResult>(await controller.Delete(Guid.Empty, Note, DeleteRequest, default));
        Assert.IsType<BadRequestObjectResult>(await controller.Delete(Member, Guid.Empty, DeleteRequest, default));
        Assert.IsType<BadRequestObjectResult>(await controller.Delete(Member, Note, null, default));
        Assert.IsType<BadRequestObjectResult>(await controller.Delete(Member, Note,
            DeleteRequest with { Branch = "system:" + Guid.NewGuid() }, default));
        Assert.Equal(0, gateway.Calls);
    }
    [Theory] [InlineData(401)] [InlineData(403)] [InlineData(404)] [InlineData(409)]
    public async Task DeletePreservesGatewayRejections(int status)
    {
        var gateway = new Gateway { Failure = new MemberNotesException(status, "Denied") };
        var result = Assert.IsType<ObjectResult>(await Controller(gateway).Delete(Member, Note, DeleteRequest, default));
        Assert.Equal(status, result.StatusCode);
    }
    [Fact] public async Task CancellationIsPreserved()
    {
        var gateway = new Gateway { Failure = new OperationCanceledException() };
        using var token = new CancellationTokenSource(); token.Cancel();
        await Assert.ThrowsAsync<OperationCanceledException>(() => Controller(gateway).Create(Member, Request, token.Token));
    }
}
