// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using System.Data.Common;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Account;

public sealed record AccountSecurityResponse(
    string Email,
    bool IsEmailVerified,
    bool IsLocked,
    AccountSecuritySession Session);

public sealed record AccountSecuritySession(
    Guid SessionId,
    string? Device,
    string? Browser,
    string? IpAddress,
    string? CountryCode,
    DateTime LastActivityAtUtc,
    bool IsCurrentSession);

internal sealed record AccountSecurityRead(
    bool IsEmailVerified,
    bool IsLocked,
    AccountSecuritySession? Session);

internal static class AccountSecurityReader
{
    public static async Task<AccountSecurityResponse?> ReadAsync(
        IConfiguration configuration,
        Guid accountId,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var connectionString = configuration.GetConnectionString(AccountConfigurationKeys.ConnectionStringName)
            ?? throw new InvalidOperationException($"{AccountConfigurationKeys.ConnectionStringName} is not configured.");

        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = CreateCommand(connection, accountId, sessionId);

        AccountSecurityRead? values;
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            values = await ReadResultSetsAsync(reader, cancellationToken);
        }

        // SqlClient populates output parameters after the reader has closed.
        return CreateResponse(values, command.Parameters["@Email"].Value as string, sessionId);
    }

    internal static SqlCommand CreateCommand(SqlConnection connection, Guid accountId, Guid sessionId)
    {
        var command = new SqlCommand("dbo.pb_read_account_security", connection)
        {
            CommandType = CommandType.StoredProcedure
        };
        var email = command.Parameters.Add("@Email", SqlDbType.NVarChar, 320);
        email.Direction = ParameterDirection.InputOutput;
        email.Value = DBNull.Value;

        command.Parameters.Add("@CurrentSessionId", SqlDbType.UniqueIdentifier).Value = sessionId;
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;
        return command;
    }

    internal static async Task<AccountSecurityRead?> ReadResultSetsAsync(
        DbDataReader reader, CancellationToken cancellationToken)
    {
        if (!await reader.ReadAsync(cancellationToken))
        {
            return null;
        }

        var verified = reader.GetBoolean(reader.GetOrdinal("IsEmailVerified"));
        var locked = reader.GetBoolean(reader.GetOrdinal("IsLocked"));
        if (await reader.ReadAsync(cancellationToken))
        {
            throw new InvalidOperationException("Account security returned more than one account.");
        }

        if (!await reader.NextResultAsync(cancellationToken))
        {
            throw new InvalidOperationException("Account security did not return its session result set.");
        }

        AccountSecuritySession? session = null;
        if (await reader.ReadAsync(cancellationToken))
        {
            session = new AccountSecuritySession(
                reader.GetGuid(reader.GetOrdinal("SessionId")),
                ReadNullableString(reader, "Device"),
                ReadNullableString(reader, "Browser"),
                ReadNullableString(reader, "IpAddress"),
                ReadNullableString(reader, "CountryCode"),
                DateTime.SpecifyKind(reader.GetDateTime(reader.GetOrdinal("LastActivityAtUtc")), DateTimeKind.Utc),
                reader.GetBoolean(reader.GetOrdinal("IsCurrentSession")));

            if (await reader.ReadAsync(cancellationToken))
            {
                throw new InvalidOperationException("Account security returned more than one session.");
            }
        }

        return new AccountSecurityRead(verified, locked, session);
    }

    internal static AccountSecurityResponse? CreateResponse(
        AccountSecurityRead? values, string? email, Guid authenticatedSessionId)
    {
        if (values is null || values.Session is not { } session
            || !session.IsCurrentSession
            || session.SessionId != authenticatedSessionId
            || string.IsNullOrWhiteSpace(email))
        {
            return null;
        }

        return new AccountSecurityResponse(email, values.IsEmailVerified, values.IsLocked, session);
    }

    private static string? ReadNullableString(DbDataReader reader, string name)
    {
        var ordinal = reader.GetOrdinal(name);
        return reader.IsDBNull(ordinal) ? null : reader.GetString(ordinal);
    }
}
