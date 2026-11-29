// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Globalization;
using Microsoft.Extensions.Logging;
using Serilog.Events;
using Serilog.Formatting;

namespace PluralBridge.Api.Logging;

/// <summary>
/// Console and debug formatter. Operational records use the 80-column layout. Other events are wrapped to the same width.
/// </summary>
/// <remarks>
/// The file sink does not use this formatter. It keeps the single-line message produced with the log event.
/// </remarks>
internal sealed class PluralBridgeConsoleFormatter : ITextFormatter
{
	public void Format(LogEvent logEvent, TextWriter output)
	{
		var timestamp = logEvent.Timestamp;
		if (TryReadOperational(logEvent, out var record))
		{
			output.WriteLine(ConsoleLogText.Format(timestamp, record));
			return;
		}

		var message = logEvent.RenderMessage(CultureInfo.InvariantCulture);
		if (logEvent.Exception is not null)
		{
			message = string.IsNullOrEmpty(message)
				? logEvent.Exception.Message
				: message + " " + logEvent.Exception.Message;
		}

		var level = LevelFrom(logEvent.Level);
		var prefix = $"[{timestamp.ToString("HH:mm:ss", CultureInfo.InvariantCulture)} {ConsoleLogText.LevelToken(level)}] ";
		var first = true;
		foreach (var piece in ConsoleLogText.Wrap(message, ConsoleLogText.Columns - prefix.Length))
		{
			output.WriteLine((first ? prefix : ConsoleLogText.Indent) + piece);
			first = false;
		}
	}

	private static bool TryReadOperational(LogEvent logEvent, out OperationalRecord record)
	{
		record = null!;
		if (!TryScalar(logEvent, "Stage", out var stage) || !TryScalar(logEvent, "Outcome", out var outcome))
		{
			return false;
		}

		record = new OperationalRecord(
			stage,
			outcome,
			TryScalar(logEvent, "ElapsedMs", out var elapsed) ? elapsed : null,
			TryScalar(logEvent, "TraceId", out var traceId) ? traceId : null,
			TryScalar(logEvent, "CorrelationId", out var correlationId) ? correlationId : null,
			TryGuid(logEvent, "uid"),
			TryScalar(logEvent, "Method", out var method) ? method : null,
			TryScalar(logEvent, "Path", out var path) ? path : null,
			TryStatus(logEvent),
			TryScalar(logEvent, "EventCode", out var eventCode) ? eventCode : null,
			TryScalar(logEvent, "Summary", out var summary) ? summary : null,
			TryScalar(logEvent, "SqlFacts", out var sqlFacts) ? sqlFacts : null,
			TryScalar(logEvent, "Detail", out var detail) ? detail?.Replace(OperationalRecord.DetailSeparator, "\n", StringComparison.Ordinal) : null,
			LevelFrom(logEvent.Level),
			TryScalar(logEvent, "WorkflowId", out var workflowId) ? workflowId : null,
			TryScalar(logEvent, "TargetType", out var targetType) ? targetType : null,
			TryGuid(logEvent, "TargetId"),
			TryScalar(logEvent, "AnchorType", out var anchorType) ? anchorType : null,
			TryGuid(logEvent, "AnchorId"),
			TryScalar(logEvent, "Action", out var action) ? action : null,
			TryScalar(logEvent, "Fields", out var fields) ? fields : null);
		return true;
	}

	private static LogLevel LevelFrom(LogEventLevel level)
	{
		return level switch
		{
			LogEventLevel.Verbose => LogLevel.Trace,
			LogEventLevel.Debug => LogLevel.Debug,
			LogEventLevel.Warning => LogLevel.Warning,
			LogEventLevel.Error => LogLevel.Error,
			LogEventLevel.Fatal => LogLevel.Critical,
			_ => LogLevel.Information
		};
	}

	private static bool TryScalar(LogEvent logEvent, string name, [System.Diagnostics.CodeAnalysis.NotNullWhen(true)] out string? value)
	{
		value = null;
		if (!logEvent.Properties.TryGetValue(name, out var property) || property is not ScalarValue scalar || scalar.Value is null)
		{
			return false;
		}

		value = Convert.ToString(scalar.Value, CultureInfo.InvariantCulture);
		return !string.IsNullOrEmpty(value);
	}

	private static Guid? TryGuid(LogEvent logEvent, string name)
	{
		return TryScalar(logEvent, name, out var value) && Guid.TryParse(value, out var accountId)
			? accountId
			: null;
	}

	private static int? TryStatus(LogEvent logEvent)
	{
		return TryScalar(logEvent, "Status", out var value) && int.TryParse(value, NumberStyles.Integer, CultureInfo.InvariantCulture, out var status)
			? status
			: null;
	}
}
