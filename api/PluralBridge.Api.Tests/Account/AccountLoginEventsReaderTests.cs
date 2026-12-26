// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Account;

namespace PluralBridge.Api.Tests.Account;

public sealed class AccountLoginEventsReaderTests
{
    [Fact]
    public void Command_UsesAccountGuidAndBoundedPaging()
    {
        var account = Guid.NewGuid();
        using var connection = new SqlConnection();
        using var command = AccountLoginEventsReader.CreateCommand(connection, account, 2, 10, false);
        Assert.Equal("dbo.pb_read_account_login_events", command.CommandText);
        Assert.Equal(CommandType.StoredProcedure, command.CommandType);
        Assert.Equal(account, Assert.IsType<Guid>(command.Parameters["@AccountId"].Value));
        Assert.Equal(2, Assert.IsType<int>(command.Parameters["@Page"].Value));
        Assert.Equal(10, Assert.IsType<int>(command.Parameters["@PageSize"].Value));
        Assert.False(Assert.IsType<bool>(command.Parameters["@Descending"].Value));
        Assert.Equal(SqlDbType.BigInt, command.Parameters["@TotalCount"].SqlDbType);
        Assert.Equal(ParameterDirection.Output, command.Parameters["@TotalCount"].Direction);
        Assert.False(AccountLoginEventsReader.IsValidPage(-1, 20));
        Assert.False(AccountLoginEventsReader.IsValidPage(0, 100));
        Assert.True(AccountLoginEventsReader.IsValidPage(0, 5));
    }

    [Fact]
    public async Task ReadRows_PreservesNullableMetadataAndUtc()
    {
        var table = Table();
        var id = Guid.NewGuid();
        table.Rows.Add(id, new DateTime(2026, 12, 26, 4, 0, 0), false, DBNull.Value, DBNull.Value);
        using var reader = new DataTableReader(table);
        var result = Assert.Single(await AccountLoginEventsReader.ReadRowsAsync(reader, 5, CancellationToken.None));
        Assert.Equal(id, result.EventId);
        Assert.False(result.Successful);
        Assert.Null(result.IpAddress);
        Assert.Null(result.CountryCode);
        Assert.Equal(DateTimeKind.Utc, result.CreatedAtUtc.Kind);
    }

    [Fact]
    public async Task ReadRows_RejectsTooManyRows()
    {
        var table = Table();
        for (var i = 0; i < 6; i++)
            table.Rows.Add(Guid.NewGuid(), DateTime.UtcNow, true, "::1", DBNull.Value);
        using var reader = new DataTableReader(table);
        await Assert.ThrowsAsync<InvalidOperationException>(
            () => AccountLoginEventsReader.ReadRowsAsync(reader, 5, CancellationToken.None));
    }

    private static DataTable Table()
    {
        var table = new DataTable();
        table.Columns.Add("EventId", typeof(Guid));
        table.Columns.Add("CreatedAtUtc", typeof(DateTime));
        table.Columns.Add("Successful", typeof(bool));
        table.Columns.Add("IpAddress", typeof(string));
        table.Columns.Add("CountryCode", typeof(string));
        return table;
    }
}
