// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Reflection;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Hosting;
using PluralBridge.Api;
using Serilog;
using Serilog.Core;
using Serilog.Events;

namespace PluralBridge.Api.Tests;

public sealed class HostProcessDiagnosticsTests
{
	[Fact]
	public void FormatSqlFacts_IncludesNumberClassAndStateFromTheExceptionAndItsInnerExceptions()
	{
		var inner = CreateSqlException(3960, 7, 16, "Snapshot isolation transaction aborted.");
		var outer = CreateSqlException(0, 1, 11, "Operation cancelled by user.", inner);
		var wrapped = new InvalidOperationException("request failed", outer);
		var aggregate = new AggregateException(outer, CreateSqlException(1205, 2, 13, "deadlock"));

		Assert.Equal("none", HostProcessDiagnostics.FormatSqlFacts(new InvalidOperationException("plain")));
		Assert.Equal("Number=3960 Class=16 State=7", HostProcessDiagnostics.FormatSqlFacts(inner));
		Assert.Contains("Number=0 Class=11 State=1", HostProcessDiagnostics.FormatSqlFacts(wrapped));
		Assert.Contains("Number=3960 Class=16 State=7", HostProcessDiagnostics.FormatSqlFacts(wrapped));

		var aggregateFacts = HostProcessDiagnostics.FormatSqlFacts(aggregate);
		Assert.Contains("Number=0 Class=11 State=1", aggregateFacts);
		Assert.Contains("Number=3960 Class=16 State=7", aggregateFacts);
		Assert.Contains("Number=1205 Class=13 State=2", aggregateFacts);
		Assert.DoesNotContain("password", aggregateFacts, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("?", aggregateFacts);
	}

	[Fact]
	public void LogUnhandledException_RecordsTheExceptionStackAndIsTerminating()
	{
		using var logger = CreateLogger(out var writer);
		Exception thrown;
		try
		{
			throw new InvalidOperationException("unhandled boom");
		}
		catch (Exception exception)
		{
			thrown = exception;
		}

		HostProcessDiagnostics.LogUnhandledException(
			logger,
			new UnhandledExceptionEventArgs(thrown, isTerminating: true));

		var text = writer.ToString();
		Assert.Contains("ERROR", text);
		Assert.Contains("Event=UnhandledException", text);
		Assert.Contains("IsTerminating=True", text);
		Assert.Contains("SqlFacts=\"none\"", text);
		Assert.Contains("unhandled boom", text);
		Assert.Contains("LogUnhandledException_RecordsTheExceptionStackAndIsTerminating", text);
	}

	[Fact]
	public void LogUnobservedTaskException_LeavesTheExceptionUnobserved()
	{
		using var logger = CreateLogger(out var writer);
		var args = new UnobservedTaskExceptionEventArgs(
			new AggregateException(CreateSqlException(596, 1, 11, "Operation cancelled by user.")));

		HostProcessDiagnostics.LogUnobservedTaskException(logger, args);

		Assert.False(args.Observed);
		var text = writer.ToString();
		Assert.Contains("Event=UnobservedTaskException", text);
		Assert.Contains("Number=596 Class=11 State=1", text);
		Assert.DoesNotContain("SetObserved", text);
	}

	[Fact]
	public void LifetimeHandlers_LogStoppingAndStoppedWithoutThrowingFromABrokenSink()
	{
		using var logger = CreateLogger(out var writer);
		HostProcessDiagnostics.LogApplicationStopping(logger);
		HostProcessDiagnostics.LogApplicationStopped(logger);

		var text = writer.ToString();
		Assert.Contains("INFORMATION PB_HOST_LIFETIME Stage=ApplicationStopping", text);
		Assert.Contains("INFORMATION PB_HOST_LIFETIME Stage=ApplicationStopped", text);

		using var broken = new LoggerConfiguration().WriteTo.Sink(new ThrowingSink()).CreateLogger();
		var exception = Record.Exception(() => HostProcessDiagnostics.LogApplicationStopping(broken));
		Assert.Null(exception);
		exception = Record.Exception(() => HostProcessDiagnostics.LogUnobservedTaskException(
			broken,
			new UnobservedTaskExceptionEventArgs(new AggregateException(new InvalidOperationException("lost")))));
		Assert.Null(exception);
	}

	[Fact]
	public void TryRegister_SubscribesOnceAndLogsLifetimeEvents()
	{
		using var stopping = new CancellationTokenSource();
		using var stopped = new CancellationTokenSource();
		var lifetime = new TokenLifetime(stopping.Token, stopped.Token);
		var registration = new ProcessDiagnosticRegistration();
		using var logger = CreateLogger(out var writer);
		var unhandledCount = 0;
		var unobservedCount = 0;

		Assert.True(HostProcessDiagnostics.TryRegister(
			registration,
			lifetime,
			logger,
			_ => unhandledCount++,
			_ => unobservedCount++));
		Assert.False(HostProcessDiagnostics.TryRegister(
			registration,
			lifetime,
			logger,
			_ => unhandledCount++,
			_ => unobservedCount++));

		stopping.Cancel();
		stopped.Cancel();

		Assert.Equal(1, unhandledCount);
		Assert.Equal(1, unobservedCount);
		var text = writer.ToString();
		Assert.Equal(1, CountOf(text, "Stage=ApplicationStopping"));
		Assert.Equal(1, CountOf(text, "Stage=ApplicationStopped"));
	}

	[Fact]
	public void LogHostFailure_IncludesSqlFactsAndTheExceptionText()
	{
		using var logger = CreateLogger(out var writer);
		var failure = new InvalidOperationException(
			"host failed",
			CreateSqlException(53, 0, 20, "A network-related error."));

		HostProcessDiagnostics.LogHostFailure(logger, failure);

		var text = writer.ToString();
		Assert.Contains("FATAL", text);
		Assert.Contains("Event=HostFailed", text);
		Assert.Contains("Number=53 Class=20 State=0", text);
		Assert.Contains("host failed", text);
	}

	private static int CountOf(string text, string value)
	{
		var count = 0;
		var index = 0;
		while ((index = text.IndexOf(value, index, StringComparison.Ordinal)) >= 0)
		{
			count++;
			index += value.Length;
		}

		return count;
	}

	private static Logger CreateLogger(out StringWriter writer)
	{
		writer = new StringWriter();
		var captured = writer;
		return new LoggerConfiguration()
			.MinimumLevel.Verbose()
			.WriteTo.Sink(new TextSink(captured))
			.CreateLogger();
	}

	private static SqlException CreateSqlException(int number, byte state, byte errorClass, string message, Exception? inner = null)
	{
		var error = CreateSqlError(number, state, errorClass, message);
		var collection = Activator.CreateInstance(typeof(SqlErrorCollection), nonPublic: true)
			?? throw new InvalidOperationException("SqlErrorCollection could not be created.");
		var add = typeof(SqlErrorCollection).GetMethod("Add", BindingFlags.Instance | BindingFlags.Public | BindingFlags.NonPublic)
			?? throw new InvalidOperationException("SqlErrorCollection.Add could not be found.");
		add.Invoke(collection, new[] { error });

		var create = typeof(SqlException).GetMethods(BindingFlags.Static | BindingFlags.NonPublic)
			.Single(method =>
				method.Name == "CreateException"
				&& method.GetParameters().Length == 5
				&& method.GetParameters()[0].ParameterType == typeof(SqlErrorCollection)
				&& method.GetParameters()[2].ParameterType == typeof(Guid));

		return (SqlException)create.Invoke(null, new object?[] { collection, "16.0.0", Guid.Empty, inner, null })!;
	}

	private static object CreateSqlError(int number, byte state, byte errorClass, string message)
	{
		var constructor = typeof(SqlError).GetConstructor(
			BindingFlags.Instance | BindingFlags.NonPublic,
			binder: null,
			new[] { typeof(int), typeof(byte), typeof(byte), typeof(string), typeof(string), typeof(string), typeof(int), typeof(Exception) },
			modifiers: null)
			?? throw new InvalidOperationException("SqlError constructor could not be found.");

		return constructor.Invoke(new object?[] { number, state, errorClass, "fixture", message, string.Empty, 0, null })!;
	}

	private sealed class TokenLifetime(CancellationToken stopping, CancellationToken stopped) : IHostApplicationLifetime
	{
		public CancellationToken ApplicationStarted { get; } = CancellationToken.None;

		public CancellationToken ApplicationStopping { get; } = stopping;

		public CancellationToken ApplicationStopped { get; } = stopped;

		public void StopApplication()
		{
		}
	}

	private sealed class TextSink(StringWriter writer) : ILogEventSink
	{
		public void Emit(LogEvent logEvent)
		{
			writer.Write(logEvent.Level.ToString().ToUpperInvariant());
			writer.Write(' ');
			writer.WriteLine(logEvent.RenderMessage());
			if (logEvent.Exception is not null)
			{
				writer.WriteLine(logEvent.Exception);
			}
		}
	}

	private sealed class ThrowingSink : ILogEventSink
	{
		public void Emit(LogEvent logEvent)
		{
			throw new InvalidOperationException("sink failed");
		}
	}
}
