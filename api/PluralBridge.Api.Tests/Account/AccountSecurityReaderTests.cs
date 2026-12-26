// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Account;

namespace PluralBridge.Api.Tests.Account;

public sealed class AccountSecurityReaderTests
{
    [Fact]
    public void Command_UsesAuthenticatedAccountAndSessionAndEmailOutput()
    {
        var accountId = Guid.NewGuid();
        var sessionId = Guid.NewGuid();
        using var connection = new SqlConnection();
        using var command = AccountSecurityReader.CreateCommand(connection, accountId, sessionId);

        Assert.Equal("dbo.pb_read_account_security", command.CommandText);
        Assert.Equal(CommandType.StoredProcedure, command.CommandType);
        Assert.Equal(3, command.Parameters.Count);
        Assert.Equal(ParameterDirection.InputOutput, command.Parameters["@Email"].Direction);
        Assert.Equal(SqlDbType.NVarChar, command.Parameters["@Email"].SqlDbType);
        Assert.Equal(320, command.Parameters["@Email"].Size);
        Assert.Equal(DBNull.Value, command.Parameters["@Email"].Value);
        Assert.Equal(accountId, Assert.IsType<Guid>(command.Parameters["@AccountId"].Value));
        Assert.Equal(sessionId, Assert.IsType<Guid>(command.Parameters["@CurrentSessionId"].Value));
    }

    [Fact]
    public async Task ResultSets_MapAccountAndExactSessionWithNullableNetworkFields()
    {
        var sessionId = Guid.NewGuid();
        var account = AccountTable();
        account.Rows.Add(true, false);
        var sessions = SessionTable();
        sessions.Rows.Add(sessionId, "Windows", "Chrome", "::1", DBNull.Value,
            new DateTime(2026, 12, 26, 3, 14, 10), true);
        using var reader = new DataTableReader(new[] { account, sessions });

        var values = await AccountSecurityReader.ReadResultSetsAsync(reader, CancellationToken.None);
        var response = AccountSecurityReader.CreateResponse(values, "example-9@pluralbridge.org", sessionId);
        Assert.NotNull(response);
        Assert.True(response.IsEmailVerified);
        Assert.False(response.IsLocked);
        Assert.Equal("example-9@pluralbridge.org", response.Email);
        Assert.Equal(sessionId, response.Session.SessionId);
        Assert.True(response.Session.IsCurrentSession);
        Assert.Equal("Windows", response.Session.Device);
        Assert.Equal("Chrome", response.Session.Browser);
        Assert.Equal("::1", response.Session.IpAddress);
        Assert.Null(response.Session.CountryCode);
        Assert.Equal(DateTimeKind.Utc, response.Session.LastActivityAtUtc.Kind);
        Assert.Null(AccountSecurityReader.CreateResponse(values, response.Email, Guid.NewGuid()));
        Assert.Null(AccountSecurityReader.CreateResponse(values, null, sessionId));
    }

    [Fact]
    public async Task ResultSets_NoCurrentSessionDoesNotProduceAResponse()
    {
        var account = AccountTable();
        account.Rows.Add(false, true);
        using var reader = new DataTableReader(new[] { account, SessionTable() });
        var values = await AccountSecurityReader.ReadResultSetsAsync(reader, CancellationToken.None);
        Assert.NotNull(values);
        Assert.False(values.IsEmailVerified);
        Assert.True(values.IsLocked);
        Assert.Null(AccountSecurityReader.CreateResponse(values, "person@example.test", Guid.NewGuid()));
    }

    [Fact]
    public async Task ResultSets_RejectsUnexpectedSecondSession()
    {
        var account = AccountTable();
        account.Rows.Add(true, false);
        var sessions = SessionTable();
        for (var i = 0; i < 2; i++)
        {
            sessions.Rows.Add(Guid.NewGuid(), DBNull.Value, DBNull.Value, DBNull.Value, DBNull.Value,
                DateTime.UtcNow, true);
        }
        using var reader = new DataTableReader(new[] { account, sessions });
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => AccountSecurityReader.ReadResultSetsAsync(reader, CancellationToken.None));
    }

    private static DataTable AccountTable()
    {
        var table = new DataTable();
        table.Columns.Add("IsEmailVerified", typeof(bool));
        table.Columns.Add("IsLocked", typeof(bool));
        return table;
    }

    private static DataTable SessionTable()
    {
        var table = new DataTable();
        table.Columns.Add("SessionId", typeof(Guid));
        foreach (var column in new[] { "Device", "Browser", "IpAddress", "CountryCode" })
            table.Columns.Add(column, typeof(string));
        table.Columns.Add("LastActivityAtUtc", typeof(DateTime));
        table.Columns.Add("IsCurrentSession", typeof(bool));
        return table;
    }
}
