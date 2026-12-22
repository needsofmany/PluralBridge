// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Diagnostics;
using Microsoft.Extensions.Logging;

namespace PluralBridge.Api.Logging;

/// <summary>
/// Collects dialog-read timings for the request that started the scope.
/// Other relationship operations leave this scope unset and do not write these records.
/// </summary>
internal sealed class DialogReadDiagnostics : IDisposable
{
	private static readonly AsyncLocal<DialogReadDiagnostics?> Current = new();
	private readonly List<(string Command, TimeSpan Elapsed)> sql = [];
	private readonly Stopwatch? transaction;
	private TimeSpan? connection;
	private TimeSpan? authorization;
	private TimeSpan? assembly;
	private Guid? accountId;
	private bool transactionEnded;
	private bool disposed;

	private DialogReadDiagnostics(DialogReadDiagnostics? previous)
	{
		Previous = previous;
		transaction = new Stopwatch();
	}

	private DialogReadDiagnostics? Previous { get; }

	internal static DialogReadDiagnostics Begin()
	{
		var scope = new DialogReadDiagnostics(Current.Value);
		Current.Value = scope;
		return scope;
	}

	internal static void RecordConnection(TimeSpan elapsed)
	{
		if (Current.Value is { } scope) scope.connection = elapsed;
	}

	internal static void RememberAccount(Guid accountId)
	{
		if (Current.Value is { } scope) scope.accountId = accountId;
	}

	internal static void BeginTransaction()
	{
		Current.Value?.transaction?.Start();
	}

	internal static void EndTransaction()
	{
		var scope = Current.Value;
		if (scope?.transaction is null || scope.transactionEnded || !scope.transaction.IsRunning) return;
		scope.transaction.Stop();
		scope.transactionEnded = true;
	}

	internal static void RecordAuthorization(TimeSpan elapsed)
	{
		if (Current.Value is { } scope) scope.authorization = elapsed;
	}

	internal static void RecordAssembly(TimeSpan elapsed)
	{
		if (Current.Value is { } scope) scope.assembly = elapsed;
	}

	internal static async Task MeasureSqlAsync(string command, Func<Task> operation)
	{
		await MeasureSqlAsync(command, async () =>
		{
			await operation();
			return true;
		});
	}

	internal static async Task<T> MeasureSqlAsync<T>(string command, Func<Task<T>> operation)
	{
		var scope = Current.Value;
		if (scope is null) return await operation();
		var watch = Stopwatch.StartNew();
		try
		{
			return await operation();
		}
		finally
		{
			watch.Stop();
			scope.sql.Add((command, watch.Elapsed));
		}
	}

	internal void Write(ILogger logger, TimeSpan total, string outcome)
	{
		ArgumentNullException.ThrowIfNull(logger);
		var traceId = RequestTraceAmbient.TraceId;
		foreach (var (command, elapsed) in sql)
		{
			OperationalLog.Write(logger, Record(
				"dialog_read_sql", outcome, elapsed, traceId, action: command));
		}

		if (connection is TimeSpan connectionElapsed)
		{
			OperationalLog.Write(logger, Record(
				"dialog_read_connection", outcome, connectionElapsed, traceId));
		}

		if (transactionEnded && transaction is not null)
		{
			OperationalLog.Write(logger, Record(
				"dialog_read_transaction", outcome, transaction.Elapsed, traceId));
		}

		if (authorization is TimeSpan authorizationElapsed)
		{
			OperationalLog.Write(logger, Record(
				"dialog_read_authorization", outcome, authorizationElapsed, traceId));
		}

		if (assembly is TimeSpan assemblyElapsed)
		{
			OperationalLog.Write(logger, Record(
				"dialog_read_assembly", outcome, assemblyElapsed, traceId));
		}

		OperationalLog.Write(logger, Record(
			"dialog_read", outcome, total, traceId,
			method: "POST", path: "/api/me/relationships/dialog/read"));
	}

	private OperationalRecord Record(
		string stage,
		string outcome,
		TimeSpan elapsed,
		string? traceId,
		string? action = null,
		string? method = null,
		string? path = null)
		=> new(
			stage,
			outcome,
			OperationalRecord.FormatElapsed(elapsed),
			traceId,
			null,
			accountId,
			method,
			path,
			null,
			null,
			null,
			null,
			null,
			outcome == "failed" ? LogLevel.Error : LogLevel.Information,
			Action: action);

	public void Dispose()
	{
		if (disposed) return;
		disposed = true;
		EndTransaction();
		Current.Value = Previous;
	}
}
