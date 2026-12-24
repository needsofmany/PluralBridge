// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.Extensions.Logging;
using PluralBridge.Api.Logging;

namespace PluralBridge.Api.Tests;

public sealed class DialogReadDiagnosticsTests
{
    [Fact]
    public async Task DialogReadTimingRecordsSqlConnectionTransactionAuthorizationAssemblyAndTotal()
    {
        var logger = new CapturingLogger();
        using (RequestTraceAmbient.Begin("trace-dialog"))
        using (var diagnostics = DialogReadDiagnostics.Begin())
        {
            DialogReadDiagnostics.RecordConnection(TimeSpan.FromMilliseconds(11));
            DialogReadDiagnostics.RememberAccount(Guid.Parse("11111111-1111-4111-8111-111111111111"));
            await DialogReadDiagnostics.MeasureSqlAsync("defaults", () => Task.CompletedTask);
            DialogReadDiagnostics.BeginTransaction();
            DialogReadDiagnostics.RecordAuthorization(TimeSpan.FromMilliseconds(22));
            DialogReadDiagnostics.RecordAssembly(TimeSpan.FromMilliseconds(3));
            DialogReadDiagnostics.EndTransaction();
            diagnostics.Write(logger, TimeSpan.FromMilliseconds(40), "completed");
        }

        Assert.Contains(logger.Messages, message => message.Contains("Stage=dialog_read_sql", StringComparison.Ordinal) && message.Contains("Action=defaults", StringComparison.Ordinal));
        Assert.Contains(logger.Messages, message => message.Contains("Stage=dialog_read_connection", StringComparison.Ordinal) && message.Contains("ElapsedMs=11.000", StringComparison.Ordinal));
        Assert.Contains(logger.Messages, message => message.Contains("Stage=dialog_read_transaction", StringComparison.Ordinal));
        Assert.Contains(logger.Messages, message => message.Contains("Stage=dialog_read_authorization", StringComparison.Ordinal) && message.Contains("ElapsedMs=22.000", StringComparison.Ordinal));
        Assert.Contains(logger.Messages, message => message.Contains("Stage=dialog_read_assembly", StringComparison.Ordinal) && message.Contains("ElapsedMs=3.000", StringComparison.Ordinal));
        Assert.Contains(logger.Messages, message => message.Contains("Stage=dialog_read ", StringComparison.Ordinal) && message.Contains("Path=/api/me/relationships/dialog/read", StringComparison.Ordinal) && message.Contains("ElapsedMs=40.000", StringComparison.Ordinal));
        Assert.All(logger.Messages, message => Assert.Contains("TraceId=trace-dialog", message));
    }

    [Fact]
    public async Task TimingOutsideADialogReadDoesNotRecordSql()
    {
        await DialogReadDiagnostics.MeasureSqlAsync("defaults", () => Task.CompletedTask);
        DialogReadDiagnostics.RecordConnection(TimeSpan.FromMilliseconds(5));
    }

    private sealed class CapturingLogger : ILogger
    {
        internal List<string> Messages { get; } = [];
        public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;
        public bool IsEnabled(LogLevel logLevel) => true;
        public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
            => Messages.Add(formatter(state, exception));
    }
}
