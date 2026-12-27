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

namespace PluralBridge.Api.Tests;

public sealed class ScopedCustomFieldsControllerTests
{
    private static readonly Guid Account = Guid.NewGuid();
    private static readonly Guid ObjectId = Guid.NewGuid();

    [Fact]
    public void Route_RequiresAuthenticationAndUsesGet()
    {
        var controller = typeof(ScopedCustomFieldsController);
        Assert.NotNull(controller.GetCustomAttribute<AuthorizeAttribute>());
        Assert.Equal("api/me/custom-fields", controller.GetCustomAttribute<RouteAttribute>()!.Template);
        Assert.NotNull(controller.GetMethod(nameof(ScopedCustomFieldsController.Get))!.GetCustomAttribute<HttpGetAttribute>());
    }

    [Fact]
    public async Task Read_UsesAuthenticatedAccountAndPreservesOrder()
    {
        using var cancellation = new CancellationTokenSource();
        var first = new ScopedCustomField(Guid.NewGuid(), 3, "First", "Value", 0, Account, ObjectId, "member");
        var second = new ScopedCustomField(Guid.NewGuid(), 3, "Global", null, 1, null, null, null);
        var calls = 0;
        var controller = Create((account, type, id, objectType, token) =>
        {
            calls++;
            Assert.Equal(Account, account);
            Assert.Equal((byte)3, type);
            Assert.Equal(ObjectId, id);
            Assert.Equal("member", objectType);
            Assert.Equal(cancellation.Token, token);
            return Task.FromResult<IReadOnlyList<ScopedCustomField>>([first, second]);
        });
        var result = Assert.IsType<OkObjectResult>(await controller.Get(3, ObjectId, " Member ", cancellation.Token));
        var response = Assert.IsType<ScopedCustomFieldsResponse>(result.Value);
        Assert.Equal(2, response.Count);
        Assert.Collection(response.CustomFields, row => Assert.Equal(first, row), row => Assert.Equal(second, row));
        Assert.Equal(1, calls);
    }

    [Fact]
    public async Task Read_GlobalOnlyPassesNullScopeAndReturnsEmptyResult()
    {
        var controller = Create((account, type, id, objectType, _) =>
        {
            Assert.Equal(Account, account);
            Assert.Equal((byte)4, type);
            Assert.Null(id);
            Assert.Null(objectType);
            return Task.FromResult<IReadOnlyList<ScopedCustomField>>([]);
        });
        var result = Assert.IsType<OkObjectResult>(await controller.Get(4, null, null, CancellationToken.None));
        var response = Assert.IsType<ScopedCustomFieldsResponse>(result.Value);
        Assert.Equal(0, response.Count);
        Assert.Empty(response.CustomFields);
    }

    [Fact]
    public async Task Read_UnauthenticatedOrInvalidIdentityNeverQueriesSql()
    {
        var controller = Create(NeverRead);
        controller.HttpContext.User = new ClaimsPrincipal(new ClaimsIdentity());
        Assert.IsType<UnauthorizedObjectResult>(await controller.Get(3, null, null, CancellationToken.None));
        controller.HttpContext.User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, "invalid")], "Test"));
        Assert.IsType<UnauthorizedObjectResult>(await controller.Get(3, null, null, CancellationToken.None));
    }

    [Fact]
    public async Task Read_InvalidTypeOrIncompleteScopeNeverQueriesSql()
    {
        var controller = Create(NeverRead);
        foreach (var type in new int?[] { null, 0, 8 })
            Assert.IsType<BadRequestObjectResult>(await controller.Get(type, null, null, CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await controller.Get(3, ObjectId, null, CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await controller.Get(3, null, "member", CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await controller.Get(3, Guid.Empty, "member", CancellationToken.None));
        Assert.IsType<BadRequestObjectResult>(await controller.Get(3, ObjectId, "invalid", CancellationToken.None));
    }

    [Fact]
    public async Task Read_RejectsRowsFromDifferentAccountsObjectsOrTypes()
    {
        var valid = new ScopedCustomField(Guid.NewGuid(), 3, "Scoped", null, 1, Account, ObjectId, "member");
        var invalid = new[] {
            valid with { AccountId = Guid.NewGuid() },
            valid with { ObjectId = Guid.NewGuid() },
            valid with { ObjectType = "system" },
            valid with { CustomFieldTypeCode = 4 }
        };
        foreach (var row in invalid)
        {
            var controller = Create((_, _, _, _, _) => Task.FromResult<IReadOnlyList<ScopedCustomField>>([row]));
            var result = Assert.IsType<ObjectResult>(await controller.Get(3, ObjectId, "member", CancellationToken.None));
            Assert.Equal(500, result.StatusCode);
        }
    }

    [Fact]
    public void Command_UsesStoredProcedureAndTypedParameters()
    {
        using var connection = new SqlConnection();
        using var command = ScopedCustomFieldReader.CreateCommand(connection, Account, 3, ObjectId, "member");
        Assert.Equal("dbo.pb_read_custom_fields", command.CommandText);
        Assert.Equal(CommandType.StoredProcedure, command.CommandType);
        Assert.Equal(4, command.Parameters.Count);
        Assert.Equal(SqlDbType.UniqueIdentifier, command.Parameters["@AccountId"].SqlDbType);
        Assert.Equal(Account, Assert.IsType<Guid>(command.Parameters["@AccountId"].Value));
        Assert.Equal(SqlDbType.TinyInt, command.Parameters["@CustomFieldTypeCode"].SqlDbType);
        Assert.Equal((byte)3, Assert.IsType<byte>(command.Parameters["@CustomFieldTypeCode"].Value));
        Assert.Equal(SqlDbType.UniqueIdentifier, command.Parameters["@ObjectId"].SqlDbType);
        Assert.Equal(ObjectId, Assert.IsType<Guid>(command.Parameters["@ObjectId"].Value));
        Assert.Equal(SqlDbType.NVarChar, command.Parameters["@ObjectType"].SqlDbType);
        Assert.Equal(64, command.Parameters["@ObjectType"].Size);
        Assert.Equal("member", command.Parameters["@ObjectType"].Value);
        using var global = ScopedCustomFieldReader.CreateCommand(connection, Account, 4, null, null);
        Assert.Equal(DBNull.Value, global.Parameters["@ObjectId"].Value);
        Assert.Equal(DBNull.Value, global.Parameters["@ObjectType"].Value);
    }

    [Fact]
    public async Task Reader_MapsGlobalAndScopedRowsAndNullsInSqlOrder()
    {
        var table = new DataTable();
        table.Columns.Add("CustomFieldId", typeof(Guid));
        table.Columns.Add("CustomFieldTypeCode", typeof(byte));
        table.Columns.Add("FieldName", typeof(string));
        table.Columns.Add("Description", typeof(string));
        table.Columns.Add("Rank", typeof(int));
        table.Columns.Add("AccountId", typeof(Guid));
        table.Columns.Add("ObjectId", typeof(Guid));
        table.Columns.Add("ObjectType", typeof(string));
        var firstId = Guid.NewGuid();
        var secondId = Guid.NewGuid();
        table.Rows.Add(firstId, (byte)3, "Global", DBNull.Value, 1, DBNull.Value, DBNull.Value, DBNull.Value);
        table.Rows.Add(secondId, (byte)3, "Scoped", "Description", DBNull.Value, Account, ObjectId, "member");
        using var reader = table.CreateDataReader();
        var fields = await ScopedCustomFieldReader.ReadRowsAsync(reader, CancellationToken.None);
        Assert.Collection(fields,
            first => Assert.Equal(new ScopedCustomField(firstId, 3, "Global", null, 1, null, null, null), first),
            second => Assert.Equal(new ScopedCustomField(secondId, 3, "Scoped", "Description", null, Account, ObjectId, "member"), second));
    }

    private static Task<IReadOnlyList<ScopedCustomField>> NeverRead(Guid account, byte type, Guid? id, string? kind, CancellationToken token)
        => throw new InvalidOperationException("Invalid requests must not query SQL.");

    private static ScopedCustomFieldsController Create(
        Func<Guid, byte, Guid?, string?, CancellationToken, Task<IReadOnlyList<ScopedCustomField>>> read)
    {
        var controller = new ScopedCustomFieldsController(read, NullLogger<ScopedCustomFieldsController>.Instance)
        {
            ControllerContext = new ControllerContext
            {
                HttpContext = new DefaultHttpContext
                {
                    User = new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, Account.ToString())], "Test"))
                }
            }
        };
        return controller;
    }
}
