// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Reflection;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging.Abstractions;
using PluralBridge.Api.Controllers;
using PluralBridge.Api.Notes;

namespace PluralBridge.Api.Tests;

public sealed class MemberCustomFieldsEndpointTests
{
    private static readonly Guid Account = Guid.NewGuid(), Member = Guid.NewGuid(), Anchor = Guid.NewGuid(), Field = Guid.NewGuid();
    private static readonly string Branch = $"system:{Anchor:D}";
    private static readonly MemberCustomField Row = new(Field, "Role", "Protector", 1, DateTime.UtcNow, null);
    private static readonly CancellationToken Token = new CancellationTokenSource().Token;

    [Fact]
    public void Routes_AreAuthorizedAndNoStore()
    {
        var type = typeof(MemberCustomFieldsController);
        Assert.NotNull(type.GetCustomAttribute<ApiControllerAttribute>());
        Assert.NotNull(type.GetCustomAttribute<AuthorizeAttribute>());
        Assert.Null(type.GetCustomAttribute<AllowAnonymousAttribute>());
        Assert.Equal("api/me/members/{memberId:guid}/custom-fields", type.GetCustomAttribute<RouteAttribute>()!.Template);
        Assert.True(type.GetCustomAttribute<ResponseCacheAttribute>()!.NoStore);
        Assert.NotNull(type.GetMethod("Get")!.GetCustomAttribute<HttpGetAttribute>());
        Assert.NotNull(type.GetMethod("Create")!.GetCustomAttribute<HttpPostAttribute>());
        Assert.Equal("{fieldId:guid}", type.GetMethod("Update")!.GetCustomAttribute<HttpPutAttribute>()!.Template);
        Assert.Equal("{fieldId:guid}", type.GetMethod("Delete")!.GetCustomAttribute<HttpDeleteAttribute>()!.Template);
    }

    [Fact]
    public async Task Read_ReturnsOrderedFieldsForSignedInAccountAndSelectedBranch()
    {
        var second = Row with { CustomFieldId = Guid.NewGuid(), Rank = null };
        var fake = new Gateway { Rows = new[] { Row, second } };
        var result = Assert.IsType<OkObjectResult>(await Controller(fake).Get(Member, "system", Anchor, "House", Branch, Token));
        Assert.Equal(new[] { Row, second }, Assert.IsType<MemberCustomFieldsResponse>(result.Value).CustomFields.ToArray());
        Assert.Equal("read", fake.Operation);
        AssertCall(fake);
    }

    [Fact]
    public async Task Read_EmptyResultIsSuccessful()
    {
        var fake = new Gateway { Rows = Array.Empty<MemberCustomField>() };
        var result = Assert.IsType<OkObjectResult>(await Controller(fake).Get(Member, "system", Anchor, "House", Branch, Token));
        Assert.Empty(Assert.IsType<MemberCustomFieldsResponse>(result.Value).CustomFields);
        AssertCall(fake);
    }

    [Fact]
    public async Task Create_UsesAddAndReturnsGeneratedIdentity()
    {
        var fake = new Gateway();
        var result = Assert.IsType<ObjectResult>(await Controller(fake).Create(Member, Request("  Role  ", "Protector"), Token));
        Assert.Equal(201, result.StatusCode);
        Assert.Equal(Row, Assert.IsType<MemberCustomFieldResponse>(result.Value).CustomField);
        Assert.Equal("add", fake.Operation);
        Assert.Null(fake.FieldId);
        Assert.Equal("Role", fake.Name);
        Assert.Equal("Protector", fake.Description);
        AssertCall(fake);
    }

    [Fact]
    public async Task Update_UsesExactFieldIdentityAndClearsValue()
    {
        var fake = new Gateway { Saved = Row with { Description = null } };
        var result = Assert.IsType<OkObjectResult>(await Controller(fake).Update(Member, Field, Request("Role", null), Token));
        Assert.Null(Assert.IsType<MemberCustomFieldResponse>(result.Value).CustomField.Description);
        Assert.Equal("update", fake.Operation);
        Assert.Equal(Field, fake.FieldId);
        Assert.Null(fake.Description);
        AssertCall(fake);
    }

    [Fact]
    public async Task Delete_UsesExactFieldIdentityAndReturnsNoContent()
    {
        var fake = new Gateway();
        Assert.IsType<NoContentResult>(await Controller(fake).Delete(Member, Field,
            new("system", Anchor, "House", Branch), Token));
        Assert.Equal("delete", fake.Operation);
        Assert.Equal(Field, fake.FieldId);
        Assert.Null(fake.Name);
        Assert.Null(fake.Description);
        AssertCall(fake);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("invalid")]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public async Task InvalidIdentity_AllFourActionsRejectBeforeGateway(string? identity)
    {
        var fake = new Gateway();
        var controller = Controller(fake, identity, true);
        Assert.IsType<UnauthorizedObjectResult>(await controller.Get(Member, "system", Anchor, "House", Branch, Token));
        Assert.IsType<UnauthorizedObjectResult>(await controller.Create(Member, Request("Role", "Value"), Token));
        Assert.IsType<UnauthorizedObjectResult>(await controller.Update(Member, Field, Request("Role", "Value"), Token));
        Assert.IsType<UnauthorizedObjectResult>(await controller.Delete(Member, Field, new("system", Anchor, "House", Branch), Token));
        Assert.Equal(0, fake.Calls);
    }

    [Fact]
    public async Task AnonymousIdentityCannotUseGatewayEvenWithAccountClaim()
    {
        var fake = new Gateway();
        var controller = Controller(fake, Account.ToString("D"), false);
        Assert.IsType<UnauthorizedObjectResult>(await controller.Create(Member, Request("Role", "Value"), Token));
        Assert.Equal(0, fake.Calls);
    }

    [Fact]
    public async Task InvalidScopeAndMissingBodiesNeverCallGateway()
    {
        var fake = new Gateway();
        var c = Controller(fake);
        Assert.IsType<BadRequestObjectResult>(await c.Get(Guid.Empty, "system", Anchor, "House", Branch, Token));
        Assert.IsType<BadRequestObjectResult>(await c.Get(Member, "system", Anchor, "House", $"system:{Guid.NewGuid():D}", Token));
        Assert.IsType<BadRequestObjectResult>(await c.Get(Member, "member", Anchor, "House", Branch, Token));
        Assert.IsType<BadRequestObjectResult>(await c.Get(Member, "system", Anchor, null, Branch, Token));
        Assert.IsType<BadRequestObjectResult>(await c.Create(Member, null, Token));
        Assert.IsType<BadRequestObjectResult>(await c.Update(Member, Guid.Empty, Request("Role", "Value"), Token));
        Assert.IsType<BadRequestObjectResult>(await c.Update(Member, Field, Request("Role", "Value") with { Branch = null }, Token));
        Assert.IsType<BadRequestObjectResult>(await c.Delete(Member, Field, null, Token));
        Assert.IsType<BadRequestObjectResult>(await c.Delete(Member, Guid.Empty, new("system", Anchor, "House", Branch), Token));
        Assert.IsType<BadRequestObjectResult>(await c.Delete(Member, Field, new("system", Guid.Empty, "House", Branch), Token));
        Assert.Equal(0, fake.Calls);
    }

    [Theory]
    [InlineData(null, "Value")]
    [InlineData("   ", "Value")]
    [InlineData("Line\nName", "Value")]
    [InlineData("Line\tName", "Value")]
    [InlineData("Name", "Line\rValue")]
    [InlineData("Name", "Line\u0085Value")]
    [InlineData("Name", "Line\u2028Value")]
    [InlineData("Name", "Line\u2029Value")]
    public async Task InvalidTextNeverCallsGateway(string? name, string? value)
    {
        var fake = new Gateway();
        Assert.IsType<BadRequestObjectResult>(await Controller(fake).Create(Member, Request(name, value), Token));
        Assert.Equal(0, fake.Calls);
    }

    [Fact]
    public async Task OverlengthNameRejectedAndMaximumAccepted()
    {
        var fake = new Gateway();
        var c = Controller(fake);
        Assert.IsType<BadRequestObjectResult>(await c.Create(Member, Request(new string('x', 511), "Value"), Token));
        Assert.Equal(0, fake.Calls);
        var result = Assert.IsType<ObjectResult>(await c.Create(Member, Request(new string('x', 510), ""), Token));
        Assert.Equal(201, result.StatusCode);
        Assert.Equal(510, fake.Name!.Length);
        Assert.Equal("", fake.Description);
    }

    [Theory]
    [InlineData(400)]
    [InlineData(401)]
    [InlineData(403)]
    [InlineData(404)]
    [InlineData(409)]
    public async Task GatewayStatusIsPreserved(int status)
    {
        var fake = new Gateway { Failure = new MemberCustomFieldException(status, "Safe message") };
        var response = Assert.IsType<ObjectResult>(await Controller(fake).Update(Member, Field, Request("Role", "Value"), Token));
        Assert.Equal(status, response.StatusCode);
    }

    [Fact]
    public async Task UnexpectedFailureIsSanitized()
    {
        var fake = new Gateway { Failure = new InvalidOperationException("Sensitive text") };
        var result = Assert.IsType<ObjectResult>(await Controller(fake).Get(Member, "system", Anchor, "House", Branch, Token));
        Assert.Equal(500, result.StatusCode);
        Assert.DoesNotContain("Sensitive text", System.Text.Json.JsonSerializer.Serialize(result.Value));
    }

    [Fact]
    public async Task CancellationIsNotConvertedToServerError()
    {
        var fake = new Gateway { Failure = new OperationCanceledException() };
        await Assert.ThrowsAsync<OperationCanceledException>(() =>
            Controller(fake).Get(Member, "system", Anchor, "House", Branch, new CancellationToken(true)));
    }

    [Fact]
    public async Task ReadGate_RejectsBeforeStoredProcedureExecutes()
    {
        var invoked = false;
        var failure = await Assert.ThrowsAsync<MemberCustomFieldException>(() =>
            SqlMemberCustomFieldGateway.ReadAuthorizedAsync(() => Task.FromResult(false), () =>
            {
                invoked = true; return Task.FromResult<IReadOnlyList<MemberCustomField>>(new[] { Row });
            }));
        Assert.Equal(403, failure.Status);
        Assert.False(invoked);
    }

    [Fact]
    public async Task ReadGate_ExecutesOnlyAfterAuthorization()
    {
        var events = new List<string>();
        var result = await SqlMemberCustomFieldGateway.ReadAuthorizedAsync(
            () => { events.Add("authorize"); return Task.FromResult(true); },
            () => { events.Add("read"); return Task.FromResult<IReadOnlyList<MemberCustomField>>(new[] { Row }); });
        Assert.Equal(new[] { "authorize", "read" }, events.ToArray());
        Assert.Equal(Row, Assert.Single(result));
    }

    [Fact]
    public void ReadAccess_RequiresValidBranchExactAnchorAndMember()
    {
        var anchor = new MemberNotesAnchor("system", Anchor, "House", Branch);
        var profile = new AnchorMemberProfile(Member, "Member", null, null, null, null, null, null, false);
        var bundle = new AnchorProfileBundle(new[] { profile }, true,
            new[] { new AnchorBranchAnchor("system", Anchor, null, null, null, null) },
            Array.Empty<AnchorMemberPlacement>(), Array.Empty<AnchorMemberFronting>(), Array.Empty<AnchorMemberAvatar>());
        Assert.True(SqlMemberNotesGateway.CanRead(bundle, Member, anchor));
        Assert.False(SqlMemberNotesGateway.CanRead(bundle with { BranchValid = false }, Member, anchor));
        Assert.False(SqlMemberNotesGateway.CanRead(bundle, Guid.NewGuid(), anchor));
        Assert.False(SqlMemberNotesGateway.CanRead(bundle, Member, anchor with { AnchorObjectId = Guid.NewGuid() }));
    }

    [Fact]
    public async Task SaveGate_AuthorizesThenExecutesThenCommits()
    {
        var events = new List<string>();
        var result = await SqlMemberCustomFieldGateway.SaveAuthorizedAsync(
            () => { events.Add("authorize"); return Task.CompletedTask; },
            () => { events.Add("save"); return Task.FromResult(Row); },
            () => { events.Add("commit"); return Task.CompletedTask; });
        Assert.Equal(new[] { "authorize", "save", "commit" }, events.ToArray());
        Assert.Equal(Row, result);
    }

    [Fact]
    public async Task SaveGate_DeniedAuthorizationPreventsMutationAndCommit()
    {
        var events = new List<string>();
        await Assert.ThrowsAsync<MemberCustomFieldException>(() => SqlMemberCustomFieldGateway.SaveAuthorizedAsync(
            () => throw new MemberCustomFieldException(403, "Denied"),
            () => { events.Add("save"); return Task.FromResult(Row); },
            () => { events.Add("commit"); return Task.CompletedTask; }));
        Assert.Empty(events);
    }

    [Fact]
    public async Task SaveGate_RejectedProcedurePreventsCommit()
    {
        var committed = false;
        await Assert.ThrowsAsync<MemberCustomFieldException>(() => SqlMemberCustomFieldGateway.SaveAuthorizedAsync(
            () => Task.CompletedTask,
            () => Task.FromResult(SqlMemberCustomFieldGateway.ConfirmSave(3, "update", Field, Array.Empty<(MemberCustomField,bool)>())),
            () => { committed = true; return Task.CompletedTask; }));
        Assert.False(committed);
    }

    [Fact]
    public void Commands_UseOnlyInstalledProceduresWithTypedExactScope()
    {
        using var connection = new SqlConnection();
        using var read = SqlMemberCustomFieldGateway.BuildReadCommand(connection, Account, Member);
        Assert.Equal("dbo.pb_read_member_custom_fields", read.CommandText);
        Assert.Equal(CommandType.StoredProcedure, read.CommandType);
        Assert.Equal(2, read.Parameters.Count);
        Assert.Equal(SqlDbType.UniqueIdentifier, read.Parameters["@AccountId"].SqlDbType);
        Assert.Equal(Account, read.Parameters["@AccountId"].Value);
        Assert.Equal(Member, read.Parameters["@MemberId"].Value);
        using var save = SqlMemberCustomFieldGateway.BuildSaveCommand(connection, null, Account, Member, "update", Field, "Role", null);
        Assert.Equal("dbo.pb_save_member_custom_field", save.CommandText);
        Assert.Equal(CommandType.StoredProcedure, save.CommandType);
        Assert.Equal(7, save.Parameters.Count);
        Assert.Equal(Account, save.Parameters["@AccountId"].Value);
        Assert.Equal(Member, save.Parameters["@MemberId"].Value);
        Assert.Equal(SqlDbType.UniqueIdentifier, save.Parameters["@CustomFieldId"].SqlDbType);
        Assert.Equal(Field, save.Parameters["@CustomFieldId"].Value);
        Assert.Equal("update", save.Parameters["@Operation"].Value);
        Assert.Equal(16, save.Parameters["@Operation"].Size);
        Assert.Equal(-1, save.Parameters["@FieldName"].Size);
        Assert.Equal(-1, save.Parameters["@Description"].Size);
        Assert.Equal(DBNull.Value, save.Parameters["@Description"].Value);
        Assert.Equal(ParameterDirection.ReturnValue, save.Parameters["@ReturnCode"].Direction);
        using var add = SqlMemberCustomFieldGateway.BuildSaveCommand(connection, null, Account, Member, "add", null, "Role", "Value");
        Assert.Equal(DBNull.Value, add.Parameters["@CustomFieldId"].Value);
        using var delete = SqlMemberCustomFieldGateway.BuildSaveCommand(connection, null, Account, Member, "delete", Field, null, null);
        Assert.Equal(DBNull.Value, delete.Parameters["@FieldName"].Value);
        Assert.Equal(DBNull.Value, delete.Parameters["@Description"].Value);
    }

    [Fact]
    public void Reader_MapsNullableFieldsAndUtcTimestamps()
    {
        using var table = new DataTable();
        table.Columns.Add("CustomFieldId", typeof(Guid)); table.Columns.Add("FieldName", typeof(string));
        table.Columns.Add("Description", typeof(string)); table.Columns.Add("Rank", typeof(int));
        table.Columns.Add("CreatedAtUtc", typeof(DateTime)); table.Columns.Add("UpdatedAtUtc", typeof(DateTime));
        var stamp = new DateTime(2026, 12, 27, 4, 0, 0);
        table.Rows.Add(Field, "Role", DBNull.Value, DBNull.Value, stamp, DBNull.Value);
        table.Rows.Add(Guid.NewGuid(), "Age", "42", 2, stamp, stamp);
        using var reader = table.CreateDataReader();
        Assert.True(reader.Read());
        var first = SqlMemberCustomFieldGateway.ReadField(reader);
        Assert.Equal(Field, first.CustomFieldId); Assert.Null(first.Description); Assert.Null(first.Rank);
        Assert.Equal(DateTimeKind.Utc, first.CreatedAtUtc.Kind); Assert.Null(first.UpdatedAtUtc);
        Assert.True(reader.Read());
        var second = SqlMemberCustomFieldGateway.ReadField(reader);
        Assert.Equal("42", second.Description); Assert.Equal(2, second.Rank);
        Assert.Equal(DateTimeKind.Utc, second.UpdatedAtUtc!.Value.Kind);
    }

    [Theory]
    [InlineData(1,400)]
    [InlineData(2,403)]
    [InlineData(3,409)]
    [InlineData(4,404)]
    [InlineData(5,409)]
    public void ProcedureReturnCodes_AreMappedToSafeHttpStatuses(int code, int expected)
    {
        var error = Assert.Throws<MemberCustomFieldException>(() =>
            SqlMemberCustomFieldGateway.ConfirmSave(code, "update", Field, Array.Empty<(MemberCustomField,bool)>()));
        Assert.Equal(expected, error.Status);
    }

    [Fact]
    public void Confirmation_RequiresExactlyOneCorrectRowAndDeleteFlag()
    {
        Assert.Equal(Row, SqlMemberCustomFieldGateway.ConfirmSave(0, "add", null, new[] { (Row, false) }));
        Assert.Equal(Row, SqlMemberCustomFieldGateway.ConfirmSave(0, "update", Field, new[] { (Row, false) }));
        Assert.Equal(Row, SqlMemberCustomFieldGateway.ConfirmSave(0, "delete", Field, new[] { (Row, true) }));
        Assert.Throws<InvalidOperationException>(() => SqlMemberCustomFieldGateway.ConfirmSave(0, "add", null, Array.Empty<(MemberCustomField,bool)>()));
        Assert.Throws<InvalidOperationException>(() => SqlMemberCustomFieldGateway.ConfirmSave(0, "update", Guid.NewGuid(), new[] { (Row, false) }));
        Assert.Throws<InvalidOperationException>(() => SqlMemberCustomFieldGateway.ConfirmSave(0, "delete", Field, new[] { (Row, false) }));
        Assert.Throws<InvalidOperationException>(() => SqlMemberCustomFieldGateway.ConfirmSave(0, "add", null, new[] { (Row, false), (Row, false) }));
        Assert.Throws<InvalidOperationException>(() => SqlMemberCustomFieldGateway.ConfirmSave(4, "update", Field, new[] { (Row, false) }));
        Assert.Throws<InvalidOperationException>(() => SqlMemberCustomFieldGateway.ConfirmSave(99, "update", Field, Array.Empty<(MemberCustomField,bool)>()));
    }

    [Theory]
    [InlineData(51011,403)]
    [InlineData(51012,403)]
    [InlineData(51013,403)]
    [InlineData(51014,403)]
    [InlineData(51015,404)]
    [InlineData(51016,403)]
    [InlineData(51021,403)]
    [InlineData(50000,500)]
    public void ExistingAuthorizationSqlErrorsKeepTheirStatuses(int code, int expected)
        => Assert.Equal(expected, MemberCustomFieldsController.SqlErrorStatus(code));

    private static MemberCustomFieldSaveRequest Request(string? name, string? value) => new("system", Anchor, "House", Branch, name, value);
    private static MemberCustomFieldsController Controller(Gateway fake) => Controller(fake, Account.ToString("D"), true);
    private static MemberCustomFieldsController Controller(Gateway fake, string? identity, bool authenticated)
    {
        var claims = identity is null ? Array.Empty<Claim>() : new[] { new Claim(ClaimTypes.NameIdentifier, identity) };
        return new MemberCustomFieldsController(fake, NullLogger<MemberCustomFieldsController>.Instance)
        {
            ControllerContext = new ControllerContext { HttpContext = new DefaultHttpContext
            { User = new ClaimsPrincipal(new ClaimsIdentity(claims, authenticated ? "Test" : null)) } }
        };
    }
    private static void AssertCall(Gateway fake)
    {
        Assert.Equal(1, fake.Calls); Assert.Equal(Account.ToString("D"), fake.User!.FindFirstValue(ClaimTypes.NameIdentifier));
        Assert.Equal(Member, fake.MemberId); Assert.Equal(new MemberCustomFieldAnchor("system", Anchor, "House", Branch), fake.Anchor);
        Assert.Equal(Token, fake.Token);
    }
    private sealed class Gateway : IMemberCustomFieldGateway
    {
        internal int Calls; internal ClaimsPrincipal? User; internal Guid MemberId; internal MemberCustomFieldAnchor? Anchor;
        internal string? Operation, Name, Description; internal Guid? FieldId; internal CancellationToken Token;
        internal Exception? Failure; internal MemberCustomField Saved = Row;
        internal IReadOnlyList<MemberCustomField> Rows = new[] { Row };
        private void Capture(ClaimsPrincipal user, Guid memberId, MemberCustomFieldAnchor anchor, CancellationToken token)
        { Calls++; User=user; MemberId=memberId; Anchor=anchor; Token=token; if (Failure is not null) throw Failure; }
        public Task<IReadOnlyList<MemberCustomField>> ReadAsync(ClaimsPrincipal user, Guid memberId, MemberCustomFieldAnchor anchor, CancellationToken cancellationToken)
        { Capture(user, memberId, anchor, cancellationToken); Operation="read"; return Task.FromResult(Rows); }
        public Task<MemberCustomField> SaveAsync(ClaimsPrincipal user, Guid memberId, MemberCustomFieldAnchor anchor, string operation,
            Guid? fieldId, string? fieldName, string? description, CancellationToken cancellationToken)
        { Capture(user, memberId, anchor, cancellationToken); Operation=operation; FieldId=fieldId; Name=fieldName; Description=description; return Task.FromResult(Saved); }
    }
}
