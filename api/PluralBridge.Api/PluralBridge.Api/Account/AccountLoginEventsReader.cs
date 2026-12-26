// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using System.Data.Common;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Account;

public sealed record AccountLoginEvent(
    Guid EventId,
    DateTime CreatedAtUtc,
    bool Successful,
    string? IpAddress,
    string? CountryCode);

public sealed record AccountLoginEventsResponse(
    long TotalCount,
    int Page,
    int PageSize,
    bool Descending,
    IReadOnlyList<AccountLoginEvent> Events);

internal static class AccountLoginEventsReader
{
    internal static bool IsValidPage(int page, int pageSize) =>
        page >= 0 && pageSize is 5 or 10 or 20;

    public static async Task<AccountLoginEventsResponse> ReadAsync(
        IConfiguration configuration, Guid accountId, int page, int pageSize, bool descending,
        CancellationToken cancellationToken)
    {
        if (!IsValidPage(page, pageSize))
            throw new ArgumentOutOfRangeException(nameof(pageSize), "Invalid login history paging.");

        var connectionString = configuration.GetConnectionString(AccountConfigurationKeys.ConnectionStringName)
            ?? throw new InvalidOperationException($"{AccountConfigurationKeys.ConnectionStringName} is not configured.");
        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = CreateCommand(connection, accountId, page, pageSize, descending);
        IReadOnlyList<AccountLoginEvent> events;
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            events = await ReadRowsAsync(reader, pageSize, cancellationToken);
        }

        if (command.Parameters["@TotalCount"].Value is not long total || total < 0)
            throw new InvalidOperationException("Login history count is missing or invalid.");

        return new AccountLoginEventsResponse(total, page, pageSize, descending, events);
    }

    internal static SqlCommand CreateCommand(
        SqlConnection connection, Guid accountId, int page, int pageSize, bool descending)
    {
        var command = new SqlCommand("dbo.pb_read_account_login_events", connection)
        {
            CommandType = CommandType.StoredProcedure
        };
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;
        command.Parameters.Add("@Page", SqlDbType.Int).Value = page;
        command.Parameters.Add("@PageSize", SqlDbType.Int).Value = pageSize;
        command.Parameters.Add("@Descending", SqlDbType.Bit).Value = descending;
        command.Parameters.Add("@TotalCount", SqlDbType.BigInt).Direction = ParameterDirection.Output;
        return command;
    }

    internal static async Task<IReadOnlyList<AccountLoginEvent>> ReadRowsAsync(
        DbDataReader reader, int pageSize, CancellationToken cancellationToken)
    {
        var results = new List<AccountLoginEvent>();
        while (await reader.ReadAsync(cancellationToken))
        {
            if (results.Count == pageSize)
                throw new InvalidOperationException("Login history exceeded the requested page size.");
            results.Add(new AccountLoginEvent(
                reader.GetGuid(reader.GetOrdinal("EventId")),
                DateTime.SpecifyKind(reader.GetDateTime(reader.GetOrdinal("CreatedAtUtc")), DateTimeKind.Utc),
                reader.GetBoolean(reader.GetOrdinal("Successful")),
                ReadNullableString(reader, "IpAddress"),
                ReadNullableString(reader, "CountryCode")));
        }
        return results;
    }

    private static string? ReadNullableString(DbDataReader reader, string name)
    {
        var ordinal = reader.GetOrdinal(name);
        return reader.IsDBNull(ordinal) ? null : reader.GetString(ordinal);
    }
}
