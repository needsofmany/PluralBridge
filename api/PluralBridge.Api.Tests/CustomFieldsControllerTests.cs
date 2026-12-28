// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using System.Reflection;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests;

public sealed class CustomFieldsControllerTests
{
    private static readonly Guid AccountId = Guid.NewGuid();
    private static readonly Guid MemberId = Guid.NewGuid();
    private static readonly DateTime Created = new(2026, 12, 27, 12, 30, 0);
    private static readonly DateTime Updated = Created.AddMinutes(5);

    [Fact]
    public void Route_RemainsAuthenticatedReadOnlySystemEndpoint()
    {
        var controller = typeof(CustomFieldsController);
        Assert.NotNull(controller.GetCustomAttribute<AuthorizeAttribute>());
        Assert.Equal("api/systems/{systemId:guid}/custom-fields", controller.GetCustomAttribute<RouteAttribute>()!.Template);
        Assert.NotNull(controller.GetMethod(nameof(CustomFieldsController.Get))!.GetCustomAttribute<HttpGetAttribute>());
        Assert.DoesNotContain(controller.GetMethods(), method =>
            method.GetCustomAttribute<HttpPostAttribute>() is not null ||
            method.GetCustomAttribute<HttpPutAttribute>() is not null ||
            method.GetCustomAttribute<HttpDeleteAttribute>() is not null);
    }

    [Fact]
    public void Read_FiltersByCurrentAccountAndKeepsTheRouteSystem()
    {
        var source = File.ReadAllText(ControllerPath());
        var start = source.IndexOf("public async Task<IActionResult> Get(Guid systemId)", StringComparison.Ordinal);
        var end = source.IndexOf("private static async Task<List<CustomField>> ReadCustomFieldsAsync", StringComparison.Ordinal);
        Assert.True(start >= 0 && end > start);
        var action = source[start..end];
        var auth = action.IndexOf("currentSystem.SystemId != systemId", StringComparison.Ordinal);
        var query = action.IndexOf("customFields = await ReadCustomFieldsAsync(", StringComparison.Ordinal);
        Assert.True(auth >= 0 && query > auth);
        Assert.Contains("AccessContextHelper.IsAuthorizedForCurrentSystem(accessContext)", action, StringComparison.Ordinal);
        Assert.Contains("return Unauthorized(", action, StringComparison.Ordinal);
        Assert.Contains("return Forbid();", action, StringComparison.Ordinal);
        Assert.Contains("accessContext.CurrentAccount.AccountId", action, StringComparison.Ordinal);
        Assert.Contains("systemId = currentSystem.SystemId", action, StringComparison.Ordinal);
        Assert.Contains("canWrite = false", action, StringComparison.Ordinal);
        Assert.Contains("count = customFields.Count", action, StringComparison.Ordinal);
        Assert.Matches(@"ReadCustomFieldsAsync\(\s*connection,\s*accessContext\.CurrentAccount\.AccountId\)", action);
    }

    [Fact]
    public void Command_UsesOnlyAuthorizedAccountAndTypedParameter()
    {
        using var connection = new SqlConnection();
        using var command = CustomFieldsController.CreateCommand(connection, AccountId);
        Assert.Same(connection, command.Connection);
        Assert.Equal(CommandType.Text, command.CommandType);
        Assert.Single(command.Parameters.Cast<SqlParameter>());
        Assert.Equal(SqlDbType.UniqueIdentifier, command.Parameters["@AccountId"].SqlDbType);
        Assert.Equal(AccountId, Assert.IsType<Guid>(command.Parameters["@AccountId"].Value));
        Assert.Contains("WHERE AccountId = @AccountId", command.CommandText, StringComparison.Ordinal);
        Assert.DoesNotContain("SystemId", command.CommandText, StringComparison.Ordinal);
        Assert.DoesNotContain("OR AccountId", command.CommandText, StringComparison.OrdinalIgnoreCase);
    }

    [Fact]
    public void Command_SelectsOnlyCurrentModelAndUsesDeterministicRankOrder()
    {
        using var connection = new SqlConnection();
        using var command = CustomFieldsController.CreateCommand(connection, AccountId);
        var sql = Regex.Replace(command.CommandText, @"\s+", " ").Trim();
        Assert.Equal("SELECT CustomFieldId, FieldName, Description, CustomFieldTypeCode, [Rank], ObjectId, ObjectType, CreatedAtUtc, UpdatedAtUtc FROM dbo.pb_custom_fields WHERE AccountId = @AccountId ORDER BY CASE WHEN [Rank] IS NULL THEN 1 ELSE 0 END, [Rank], FieldName COLLATE Latin1_General_100_BIN2, CustomFieldId;", sql);
        var source = File.ReadAllText(ControllerPath());
        Assert.DoesNotMatch(@"\b(?:FieldTypeCode|DisplayOrderText|SupportsMarkdown|ImportedAtUtc|RelationshipTypeCode)\b", source);
    }

    [Fact]
    public async Task Reader_MapsEveryCurrentMemberField()
    {
        var id = Guid.NewGuid();
        using var table = Schema();
        table.Rows.Add(id, "Label", "Value", (byte)5, 7, MemberId, "member", Created, Updated);
        using var reader = table.CreateDataReader();
        var row = Assert.Single(await CustomFieldsController.ReadRowsAsync(reader));
        Assert.Equal(new CustomFieldsController.CustomField(id, "Label", "Value", 5, 7, MemberId, "member", Created, Updated), row);
    }

    [Fact]
    public async Task Reader_PreservesNullClassificationScopeRankValueAndUpdateTime()
    {
        var id = Guid.NewGuid();
        using var table = Schema();
        table.Rows.Add(id, "Unclassified", DBNull.Value, DBNull.Value, DBNull.Value, DBNull.Value, DBNull.Value, Created, DBNull.Value);
        using var reader = table.CreateDataReader();
        var row = Assert.Single(await CustomFieldsController.ReadRowsAsync(reader));
        Assert.Equal(new CustomFieldsController.CustomField(id, "Unclassified", null, null, null, null, null, Created, null), row);
    }

    [Fact]
    public async Task Reader_PreservesRowMultiplicityAndSqlOrder()
    {
        var first = Guid.NewGuid();
        var second = Guid.NewGuid();
        var third = Guid.NewGuid();
        using var table = Schema();
        table.Rows.Add(first, "Same name", "First", (byte)5, 1, MemberId, "member", Created, DBNull.Value);
        table.Rows.Add(second, "Same name", "Second", (byte)5, 1, MemberId, "member", Created, Updated);
        table.Rows.Add(third, "Unranked", DBNull.Value, (byte)7, DBNull.Value, Guid.NewGuid(), "group", Created, DBNull.Value);
        using var reader = table.CreateDataReader();
        var rows = await CustomFieldsController.ReadRowsAsync(reader);
        Assert.Equal(new[] { first, second, third }, rows.Select(row => row.CustomFieldId).ToArray());
        Assert.Equal("Second", rows[1].Description);
        Assert.Equal<byte?>(7, rows[2].CustomFieldTypeCode);
        Assert.Null(rows[2].Rank);
        Assert.Equal("group", rows[2].ObjectType);
    }

    [Fact]
    public async Task Reader_EmptyResultReturnsEmptyCollection()
    {
        using var table = Schema();
        using var reader = table.CreateDataReader();
        Assert.Empty(await CustomFieldsController.ReadRowsAsync(reader));
    }

    [Fact]
    public void ResponseRow_UsesCurrentJsonContractWithNoLegacyProperties()
    {
        var id = Guid.NewGuid();
        var row = new CustomFieldsController.CustomField(id, "Label", null, 5, 2, MemberId, "member", Created, null);
        using var json = JsonDocument.Parse(JsonSerializer.Serialize(row, new JsonSerializerOptions(JsonSerializerDefaults.Web)));
        var root = json.RootElement;
        var expected = new[] { "customFieldId", "fieldName", "description", "customFieldTypeCode", "rank", "objectId", "objectType", "createdAtUtc", "updatedAtUtc" };
        Assert.Equal(expected.OrderBy(name => name, StringComparer.Ordinal).ToArray(),
            root.EnumerateObject().Select(property => property.Name).OrderBy(name => name, StringComparer.Ordinal).ToArray());
        Assert.Equal(id, root.GetProperty("customFieldId").GetGuid());
        Assert.Equal(5, root.GetProperty("customFieldTypeCode").GetInt32());
        Assert.Equal(2, root.GetProperty("rank").GetInt32());
        Assert.Equal(MemberId, root.GetProperty("objectId").GetGuid());
        Assert.Equal("member", root.GetProperty("objectType").GetString());
        Assert.Equal(JsonValueKind.Null, root.GetProperty("description").ValueKind);
        Assert.Equal(JsonValueKind.Null, root.GetProperty("updatedAtUtc").ValueKind);
    }

    private static DataTable Schema()
    {
        var table = new DataTable();
        table.Columns.Add("CustomFieldId", typeof(Guid));
        table.Columns.Add("FieldName", typeof(string));
        table.Columns.Add("Description", typeof(string));
        table.Columns.Add("CustomFieldTypeCode", typeof(byte));
        table.Columns.Add("Rank", typeof(int));
        table.Columns.Add("ObjectId", typeof(Guid));
        table.Columns.Add("ObjectType", typeof(string));
        table.Columns.Add("CreatedAtUtc", typeof(DateTime));
        table.Columns.Add("UpdatedAtUtc", typeof(DateTime));
        return table;
    }

    private static string ControllerPath([System.Runtime.CompilerServices.CallerFilePath] string sourceFile = "")
        => Path.GetFullPath(Path.Combine(Path.GetDirectoryName(sourceFile) ?? string.Empty,
            "..", "PluralBridge.Api", "PluralBridge.Api", "Controllers", "CustomFieldsController.cs"));
}
