// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Text.Json;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests.Account;

public sealed class AccountProfilePreferenceChangesTests
{
    private static AccountProfileSaveRequest Request(string json) =>
        JsonSerializer.Deserialize<AccountProfileSaveRequest>(json, new JsonSerializerOptions(JsonSerializerDefaults.Web))!;

    [Fact]
    public void OmittedPreferencesPreserveAllExistingValues()
    {
        Assert.True(AccountProfilePreferenceChanges.TryPrepare(Request("{}"), out var changes, out var error), error);
        Assert.NotNull(changes);
        Assert.False(changes.HasChanges);
        using var command = new SqlCommand();
        changes.AddParameters(command);
        foreach (var name in new[] { "LanguageCode", "Appearance", "TimeZoneId", "ShowArchivedMembers" })
        {
            Assert.False(Assert.IsType<bool>(command.Parameters["@Set" + name].Value));
            Assert.Equal(DBNull.Value, command.Parameters["@" + name].Value);
        }
    }

    [Fact]
    public void AllPreferencesAreBoundToTheExactSqlParameters()
    {
        var request = Request("""{"languageCode":"en-US","appearance":"light","timeZoneId":"America/Los_Angeles","showArchivedMembers":true}""");
        Assert.True(AccountProfilePreferenceChanges.TryPrepare(request, out var changes, out var error), error);
        Assert.NotNull(changes);
        Assert.True(changes.HasChanges);
        using var command = new SqlCommand();
        changes.AddParameters(command);
        Assert.Equal(new[] { "@SetLanguageCode", "@LanguageCode", "@SetAppearance", "@Appearance", "@SetTimeZoneId", "@TimeZoneId", "@SetShowArchivedMembers", "@ShowArchivedMembers" },
            command.Parameters.Cast<SqlParameter>().Select(parameter => parameter.ParameterName));
        foreach (var name in new[] { "LanguageCode", "Appearance", "TimeZoneId", "ShowArchivedMembers" })
        {
            Assert.True(Assert.IsType<bool>(command.Parameters["@Set" + name].Value));
            Assert.Equal(SqlDbType.Bit, command.Parameters["@Set" + name].SqlDbType);
        }
        Assert.Equal("en-US", command.Parameters["@LanguageCode"].Value);
        Assert.Equal("light", command.Parameters["@Appearance"].Value);
        Assert.Equal("America/Los_Angeles", command.Parameters["@TimeZoneId"].Value);
        Assert.True(Assert.IsType<bool>(command.Parameters["@ShowArchivedMembers"].Value));
    }

    [Fact]
    public void ExplicitFalseIsAnUpdateRatherThanAnOmittedValue()
    {
        Assert.True(AccountProfilePreferenceChanges.TryPrepare(Request("""{"showArchivedMembers":false}"""), out var changes, out var error), error);
        Assert.NotNull(changes);
        Assert.True(changes.HasChanges);
        Assert.True(changes.SetShowArchivedMembers);
        Assert.False(changes.ShowArchivedMembers);
        Assert.False(changes.SetLanguageCode);
        Assert.False(changes.SetAppearance);
        Assert.False(changes.SetTimeZoneId);
    }

    [Theory]
    [InlineData("{\"languageCode\":null}")]
    [InlineData("{\"languageCode\":\"en US\"}")]
    [InlineData("{\"languageCode\":123}")]
    [InlineData("{\"appearance\":\"sepia\"}")]
    [InlineData("{\"appearance\":\"light \"}")]
    [InlineData("{\"appearance\":null}")]
    [InlineData("{\"timeZoneId\":\"America/Not_A_Zone\"}")]
    [InlineData("{\"timeZoneId\":\"Pacific Standard Time\"}")]
    [InlineData("{\"timeZoneId\":\"\"}")]
    [InlineData("{\"timeZoneId\":null}")]
    [InlineData("{\"showArchivedMembers\":\"false\"}")]
    [InlineData("{\"showArchivedMembers\":null}")]
    [InlineData("{\"showArchivedMembers\":0}")]
    public void InvalidPreferencesAreRejectedBeforeSql(string json)
    {
        Assert.False(AccountProfilePreferenceChanges.TryPrepare(Request(json), out var changes, out var error));
        Assert.Null(changes);
        Assert.False(string.IsNullOrWhiteSpace(error));
    }
}
