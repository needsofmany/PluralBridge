// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Account;

internal static class AccountSessionPersistence
{
    public static async Task CreateAsync(CookieSigningInContext context)
    {
        var principal = context.Principal
            ?? throw new InvalidOperationException("Sign-in principal is missing.");

        if (!Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var accountId)
            || accountId == Guid.Empty
            || !Guid.TryParse(principal.FindFirstValue(AccountSessionClaims.SessionId), out var sessionId)
            || sessionId == Guid.Empty)
        {
            throw new InvalidOperationException("Sign-in account or session identity is missing.");
        }

        var expiresAtUtc = context.Properties.ExpiresUtc?.UtcDateTime
            ?? throw new InvalidOperationException("Sign-in ticket expiration is missing.");
        var request = context.HttpContext.Request;
        var userAgent = request.Headers.UserAgent.ToString();
        var remoteIp = context.HttpContext.Connection.RemoteIpAddress;
        var ipAddress = remoteIp?.IsIPv4MappedToIPv6 == true
            ? remoteIp.MapToIPv4().ToString()
            : remoteIp?.ToString();

        var configuration = context.HttpContext.RequestServices.GetRequiredService<IConfiguration>();
        var connectionString = configuration.GetConnectionString(AccountConfigurationKeys.ConnectionStringName)
            ?? throw new InvalidOperationException($"{AccountConfigurationKeys.ConnectionStringName} is not configured.");
        var cancellationToken = context.HttpContext.RequestAborted;
        var countryCode = AccountCountryLookup.Resolve(remoteIp,
            configuration["AccountSecurity:CountryDatabasePath"],
            context.HttpContext.RequestServices.GetRequiredService<ILoggerFactory>().CreateLogger("AccountCountryLookup"));

        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = new SqlCommand("dbo.pb_create_account_session", connection)
        {
            CommandType = CommandType.StoredProcedure
        };

        command.Parameters.Add("@SessionId", SqlDbType.UniqueIdentifier).Value = sessionId;
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;
        var expirationParameter = command.Parameters.Add("@ExpiresAtUtc", SqlDbType.DateTime2);
        expirationParameter.Scale = 7;
        expirationParameter.Value = expiresAtUtc;
        command.Parameters.Add("@Device", SqlDbType.NVarChar, 128).Value =
            (object?)ReadDevice(userAgent) ?? DBNull.Value;
        command.Parameters.Add("@Browser", SqlDbType.NVarChar, 128).Value =
            (object?)ReadBrowser(userAgent) ?? DBNull.Value;
        command.Parameters.Add("@IpAddress", SqlDbType.VarChar, 45).Value =
            ipAddress is { Length: <= 45 } ? (object)ipAddress : DBNull.Value;
        command.Parameters.Add("@CountryCode", SqlDbType.Char, 2).Value =
            (object?)countryCode ?? DBNull.Value;

        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    public static async Task UpdateActivityAsync(
        IConfiguration configuration,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var connectionString = configuration.GetConnectionString(AccountConfigurationKeys.ConnectionStringName)
            ?? throw new InvalidOperationException($"{AccountConfigurationKeys.ConnectionStringName} is not configured.");

        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = new SqlCommand("dbo.pb_update_account_session_activity", connection)
        {
            CommandType = CommandType.StoredProcedure
        };
        command.Parameters.Add("@SessionId", SqlDbType.UniqueIdentifier).Value = sessionId;
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    public static async Task ValidateAsync(CookieValidatePrincipalContext context)
    {
        var principal = context.Principal;
        if (principal is null
            || !Guid.TryParse(principal.FindFirstValue(ClaimTypes.NameIdentifier), out var accountId)
            || accountId == Guid.Empty
            || !Guid.TryParse(principal.FindFirstValue(AccountSessionClaims.SessionId), out var sessionId)
            || sessionId == Guid.Empty)
        {
            await RejectSessionAsync(context);
            return;
        }

        var configuration = context.HttpContext.RequestServices.GetRequiredService<IConfiguration>();
        var connectionString = configuration.GetConnectionString(AccountConfigurationKeys.ConnectionStringName)
            ?? throw new InvalidOperationException($"{AccountConfigurationKeys.ConnectionStringName} is not configured.");
        var cancellationToken = context.HttpContext.RequestAborted;

        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = new SqlCommand("dbo.pb_validate_account_session", connection)
        {
            CommandType = CommandType.StoredProcedure
        };
        command.Parameters.Add("@SessionId", SqlDbType.UniqueIdentifier).Value = sessionId;
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;

        var result = await command.ExecuteScalarAsync(cancellationToken);
        if (result is not true)
        {
            await RejectSessionAsync(context);
        }
    }

    private static async Task RejectSessionAsync(CookieValidatePrincipalContext context)
    {
        context.RejectPrincipal();
        await context.HttpContext.SignOutAsync(context.Scheme.Name);
    }

    public static Task EndForLogoutAsync(
        HttpContext context,
        Guid? sessionId,
        ILogger logger,
        CancellationToken cancellationToken) =>
        EndForLogoutAsync(
            sessionId,
            (id, token) => EndAsync(context.RequestServices.GetRequiredService<IConfiguration>(), id, token),
            logger,
            cancellationToken);

    internal static async Task EndForLogoutAsync(
        Guid? sessionId,
        Func<Guid, CancellationToken, Task> endSession,
        ILogger logger,
        CancellationToken cancellationToken)
    {
        if (sessionId is not Guid id || id == Guid.Empty)
        {
            return;
        }

        // The browser cookie has already been cleared. A database failure must not block sign-out or its audit.
        try
        {
            await endSession(id, cancellationToken);
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Logout session end failed.");
        }
    }

    private static async Task EndAsync(
        IConfiguration configuration,
        Guid sessionId,
        CancellationToken cancellationToken)
    {
        var connectionString = configuration.GetConnectionString(AccountConfigurationKeys.ConnectionStringName)
            ?? throw new InvalidOperationException($"{AccountConfigurationKeys.ConnectionStringName} is not configured.");

        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = CreateEndSessionCommand(connection, sessionId);
        await command.ExecuteNonQueryAsync(cancellationToken);
    }

    internal static SqlCommand CreateEndSessionCommand(SqlConnection connection, Guid sessionId)
    {
        var command = new SqlCommand("dbo.pb_end_account_session", connection)
        {
            CommandType = CommandType.StoredProcedure
        };
        command.Parameters.Add("@SessionId", SqlDbType.UniqueIdentifier).Value = sessionId;
        return command;
    }

    private static bool Has(string userAgent, string token) =>
        userAgent.Contains(token, StringComparison.OrdinalIgnoreCase);

    private static string? ReadDevice(string userAgent)
    {
        if (Has(userAgent, "iPad") || (Has(userAgent, "Macintosh") && Has(userAgent, "Mobile/"))) return "iPadOS";
        if (Has(userAgent, "iPhone") || Has(userAgent, "iPod")) return "iOS";
        if (Has(userAgent, "Windows Phone")) return "Windows Phone";
        if (Has(userAgent, "Android")) return "Android";
        if (Has(userAgent, "Windows")) return "Windows";
        if (Has(userAgent, "CrOS")) return "ChromeOS";
        if (Has(userAgent, "Macintosh") || Has(userAgent, "Mac OS X")) return "macOS";
        if (Has(userAgent, "Linux")) return "Linux";
        return null;
    }

    private static string? ReadBrowser(string userAgent)
    {
        if (Has(userAgent, "Edg/") || Has(userAgent, "EdgA/") || Has(userAgent, "EdgiOS/") || Has(userAgent, "Edge/")) return "Edge";
        if (Has(userAgent, "OPR/") || Has(userAgent, "Opera/") || Has(userAgent, "OPiOS/")) return "Opera";
        if (Has(userAgent, "SamsungBrowser/")) return "Samsung Internet";
        if (Has(userAgent, "Firefox/") || Has(userAgent, "FxiOS/")) return "Firefox";
        if (Has(userAgent, "Chrome/") || Has(userAgent, "CriOS/")) return "Chrome";
        if (Has(userAgent, "Safari/")) return "Safari";
        return null;
    }
}
