// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Hosting;
using Serilog;
using Serilog.Events;

namespace PluralBridge.Api;

/// <summary>
/// Records host lifetime and process exceptions that request middleware does not see.
/// </summary>
/// <remarks>
/// The handlers write log events and then return. They do not flush sinks, mark a task exception observed, or change the runtime unobserved-task policy.
/// A hard kill, <see cref="Environment.FailFast(string)"/>, and some stack overflows never enter managed handlers. These records do not identify or prevent an earlier process exit.
/// </remarks>
internal static class HostProcessDiagnostics
{
	private static readonly ProcessDiagnosticRegistration ProcessRegistration = new();

	/// <summary>
	/// Registers lifetime and process handlers once for the running host.
	/// </summary>
	/// <param name="lifetime">The host lifetime.</param>
	internal static void Register(IHostApplicationLifetime lifetime)
	{
		TryRegister(ProcessRegistration, lifetime, Log.Logger);
	}

	/// <summary>
	/// Registers the handlers on the supplied lifetime when this registration has not already been claimed.
	/// </summary>
	/// <param name="registration">The claim that prevents a second subscription.</param>
	/// <param name="lifetime">The host lifetime.</param>
	/// <param name="logger">The Serilog logger. Information and above are retained by the host configuration.</param>
	/// <param name="subscribeUnhandled">The unhandled-exception subscription, or null to use the current app domain.</param>
	/// <param name="subscribeUnobserved">The unobserved-task subscription, or null to use <see cref="TaskScheduler"/>.</param>
	/// <returns>True when this call registered the handlers.</returns>
	internal static bool TryRegister(
		ProcessDiagnosticRegistration registration,
		IHostApplicationLifetime lifetime,
		Serilog.ILogger logger,
		Action<UnhandledExceptionEventHandler>? subscribeUnhandled = null,
		Action<EventHandler<UnobservedTaskExceptionEventArgs>>? subscribeUnobserved = null)
	{
		ArgumentNullException.ThrowIfNull(registration);
		ArgumentNullException.ThrowIfNull(lifetime);
		ArgumentNullException.ThrowIfNull(logger);

		if (!registration.TryClaim())
		{
			return false;
		}

		lifetime.ApplicationStopping.Register(() => LogApplicationStopping(logger));
		lifetime.ApplicationStopped.Register(() => LogApplicationStopped(logger));

		subscribeUnhandled ??= handler => AppDomain.CurrentDomain.UnhandledException += handler;
		subscribeUnobserved ??= handler => TaskScheduler.UnobservedTaskException += handler;

		subscribeUnhandled((_, args) => LogUnhandledException(logger, args));
		subscribeUnobserved((_, args) => LogUnobservedTaskException(logger, args));
		return true;
	}

	/// <summary>
	/// Writes the host stopping event. The sinks stay open so later shutdown events can still be written.
	/// </summary>
	/// <param name="logger">The Serilog logger.</param>
	internal static void LogApplicationStopping(Serilog.ILogger logger)
	{
		Write(logger, LogEventLevel.Information, null, "PB_HOST_LIFETIME Stage=ApplicationStopping");
	}

	/// <summary>
	/// Writes the host stopped event. The sinks stay open until the top-level host finally flushes them.
	/// </summary>
	/// <param name="logger">The Serilog logger.</param>
	internal static void LogApplicationStopped(Serilog.ILogger logger)
	{
		Write(logger, LogEventLevel.Information, null, "PB_HOST_LIFETIME Stage=ApplicationStopped");
	}

	/// <summary>
	/// Writes an unhandled exception, its text and stack, and whether the runtime is terminating.
	/// </summary>
	/// <param name="logger">The Serilog logger.</param>
	/// <param name="args">The unhandled-exception arguments.</param>
	internal static void LogUnhandledException(Serilog.ILogger logger, UnhandledExceptionEventArgs args)
	{
		ArgumentNullException.ThrowIfNull(args);

		var exception = args.ExceptionObject as Exception;
		var detail = exception?.ToString() ?? args.ExceptionObject?.ToString() ?? string.Empty;
		Write(
			logger,
			LogEventLevel.Error,
			exception,
			"PB_PROCESS_DIAGNOSTIC Event=UnhandledException IsTerminating={IsTerminating} SqlFacts={SqlFacts} Detail={Detail}",
			args.IsTerminating,
			FormatSqlFacts(exception),
			detail);
	}

	/// <summary>
	/// Writes an unobserved task exception. The exception stays unobserved.
	/// </summary>
	/// <param name="logger">The Serilog logger.</param>
	/// <param name="args">The unobserved-task arguments.</param>
	internal static void LogUnobservedTaskException(Serilog.ILogger logger, UnobservedTaskExceptionEventArgs args)
	{
		ArgumentNullException.ThrowIfNull(args);

		Write(
			logger,
			LogEventLevel.Error,
			args.Exception,
			"PB_PROCESS_DIAGNOSTIC Event=UnobservedTaskException SqlFacts={SqlFacts} Detail={Detail}",
			FormatSqlFacts(args.Exception),
			args.Exception.ToString());
	}

	/// <summary>
	/// Writes a startup or host failure. The caller rethrows after this returns.
	/// </summary>
	/// <param name="logger">The Serilog logger.</param>
	/// <param name="exception">The failure.</param>
	internal static void LogHostFailure(Serilog.ILogger logger, Exception exception)
	{
		ArgumentNullException.ThrowIfNull(exception);

		Write(
			logger,
			LogEventLevel.Fatal,
			exception,
			"PB_PROCESS_DIAGNOSTIC Event=HostFailed SqlFacts={SqlFacts} Detail={Detail}",
			FormatSqlFacts(exception),
			exception.ToString());
	}

	/// <summary>
	/// Formats SQL client number, class, and state for an exception and its inner exceptions.
	/// </summary>
	/// <param name="exception">The exception to inspect.</param>
	/// <returns><c>none</c> when the chain has no <see cref="SqlException"/>; otherwise one fact per SQL error.</returns>
	internal static string FormatSqlFacts(Exception? exception)
	{
		var facts = new List<string>();
		CollectSqlFacts(exception, facts, new HashSet<Exception>(ReferenceEqualityComparer.Instance));
		return facts.Count == 0 ? "none" : string.Join("; ", facts);
	}

	private static void CollectSqlFacts(Exception? exception, List<string> facts, HashSet<Exception> seen)
	{
		if (exception is null || !seen.Add(exception))
		{
			return;
		}

		if (exception is SqlException sql)
		{
			facts.Add(FormattableString.Invariant($"Number={sql.Number} Class={sql.Class} State={sql.State}"));
			for (var index = 1; index < sql.Errors.Count; index++)
			{
				SqlError error = sql.Errors[index];
				facts.Add(FormattableString.Invariant($"Number={error.Number} Class={error.Class} State={error.State}"));
			}
		}

		if (exception is AggregateException aggregate)
		{
			foreach (var inner in aggregate.InnerExceptions)
			{
				CollectSqlFacts(inner, facts, seen);
			}

			return;
		}

		CollectSqlFacts(exception.InnerException, facts, seen);
	}

	private static void Write(Serilog.ILogger logger, LogEventLevel level, Exception? exception, string template, params object?[] values)
	{
		try
		{
			logger.Write(level, exception, template, values);
		}
		catch (Exception loggingFailure)
		{
			// A sink failure must not replace the original process or host failure.
			_ = loggingFailure;
		}
	}
}

/// <summary>
/// One-shot claim so process diagnostics are not subscribed twice.
/// </summary>
internal sealed class ProcessDiagnosticRegistration
{
	private int _claimed;

	/// <summary>
	/// Claims this registration.
	/// </summary>
	/// <returns>True when this call owns the registration.</returns>
	internal bool TryClaim()
	{
		return Interlocked.Exchange(ref _claimed, 1) == 0;
	}
}
