// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Logging.Abstractions;
using PluralBridge.Api.Account;

namespace PluralBridge.Api.Tests.Account;

public sealed class AccountSessionLogoutTests
{
    [Fact]
    public async Task Logout_EndsExactlyTheProvidedSessionAndPassesCancellation()
    {
        var sessionId = Guid.NewGuid();
        var calls = new List<(Guid SessionId, CancellationToken Token)>();
        using var cancellation = new CancellationTokenSource();

        await AccountSessionPersistence.EndForLogoutAsync(
            sessionId,
            (id, token) =>
            {
                calls.Add((id, token));
                return Task.CompletedTask;
            },
            NullLogger.Instance,
            cancellation.Token);

        var call = Assert.Single(calls);
        Assert.Equal(sessionId, call.SessionId);
        Assert.Equal(cancellation.Token, call.Token);
    }

    [Theory]
    [InlineData(null)]
    [InlineData("00000000-0000-0000-0000-000000000000")]
    public async Task Logout_MissingOrEmptySessionIdDoesNotCallSql(string? value)
    {
        Guid? sessionId = value is null ? null : Guid.Parse(value);
        var calls = 0;
        await AccountSessionPersistence.EndForLogoutAsync(
            sessionId,
            (id, token) =>
            {
                calls++;
                return Task.CompletedTask;
            },
            NullLogger.Instance,
            CancellationToken.None);

        Assert.Equal(0, calls);
    }

    [Fact]
    public async Task Logout_DatabaseFailureIsLoggedAndDoesNotPreventCompletion()
    {
        var logger = new RecordingLogger();
        var failure = new InvalidOperationException("Test database failure");

        await AccountSessionPersistence.EndForLogoutAsync(
            Guid.NewGuid(),
            (id, token) => Task.FromException(failure),
            logger,
            CancellationToken.None);

        Assert.Same(failure, Assert.Single(logger.Errors));
    }

    [Fact]
    public void Logout_SqlCommandCallsOnlyTheExactSessionEndProcedure()
    {
        var sessionId = Guid.NewGuid();
        using var connection = new SqlConnection();
        using var command = AccountSessionPersistence.CreateEndSessionCommand(connection, sessionId);

        Assert.Equal("dbo.pb_end_account_session", command.CommandText);
        Assert.Equal(CommandType.StoredProcedure, command.CommandType);
        Assert.Same(connection, command.Connection);
        Assert.Equal(1, command.Parameters.Count);
        var parameter = command.Parameters["@SessionId"];
        Assert.Equal(SqlDbType.UniqueIdentifier, parameter.SqlDbType);
        Assert.Equal(sessionId, Assert.IsType<Guid>(parameter.Value));
    }

    [Fact]
    public void BrowserLogout_CapturesSessionBeforeCookieSignOutAndEndsItBeforeAudit()
    {
        DirectoryInfo? directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null)
        {
            var candidate = Path.Combine(directory.FullName, "api", "PluralBridge.Api", "PluralBridge.Api", "Program.cs");
            if (File.Exists(candidate))
            {
                var source = File.ReadAllText(candidate);
                var start = source.IndexOf("app.MapPost(Globals.browserLogoutRoute", StringComparison.Ordinal);
                Assert.True(start >= 0);
                var end = source.IndexOf("}).RequireAuthorization();", start, StringComparison.Ordinal);
                Assert.True(end > start);
                var logout = source[start..end];

                var claim = logout.IndexOf("context.User.FindFirstValue(AccountSessionClaims.SessionId)", StringComparison.Ordinal);
                var cookie = logout.IndexOf("await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme)", StringComparison.Ordinal);
                var database = logout.IndexOf("await AccountSessionPersistence.EndForLogoutAsync(context, sessionId, app.Logger, cancellationToken);", StringComparison.Ordinal);
                var audit = logout.IndexOf("await auditWriter.WriteAsync(", StringComparison.Ordinal);

                Assert.True(claim >= 0);
                Assert.True(cookie > claim);
                Assert.True(database > cookie);
                Assert.True(audit > database);
                return;
            }
            directory = directory.Parent;
        }

        throw new FileNotFoundException("Repository Program.cs was not found.");
    }

    private sealed class RecordingLogger : ILogger
    {
        public List<Exception?> Errors { get; } = new();
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception,
            Func<TState, Exception?, string> formatter)
        {
            if (logLevel == LogLevel.Error)
            {
                Errors.Add(exception);
            }
        }
    }
}
