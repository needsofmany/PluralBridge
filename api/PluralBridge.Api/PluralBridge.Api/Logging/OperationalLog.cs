// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.Extensions.Logging;
using Serilog.Context;
using SerilogLog = Serilog.Log;

namespace PluralBridge.Api.Logging;

/// <summary>
/// Writes one operational event. Console and file sinks receive that same event.
/// </summary>
internal static class OperationalLog
{
	internal static void Write(ILogger logger, OperationalRecord record)
	{
		ArgumentNullException.ThrowIfNull(logger);
		using (Push(record))
		{
			logger.Log(record.Level, "{OperationalFileMessage}", record.ToFileMessage());
		}
	}

	internal static void Write(OperationalRecord record)
	{
		using (Push(record))
		{
			SerilogLog.Write(ToSerilogLevel(record.Level), "{OperationalFileMessage}", record.ToFileMessage());
		}
	}

	private static IDisposable Push(OperationalRecord record)
	{
		var pushes = new List<IDisposable>
		{
			LogContext.PushProperty("Stage", record.Stage),
			LogContext.PushProperty("Outcome", record.Outcome)
		};
		PushIf(pushes, "ElapsedMs", record.ElapsedText);
		PushIf(pushes, "TraceId", record.TraceId);
		PushIf(pushes, "WorkflowId", record.WorkflowId);
		if (!string.IsNullOrEmpty(record.CorrelationId)
			&& !string.Equals(record.CorrelationId, record.TraceId, StringComparison.Ordinal))
		{
			pushes.Add(LogContext.PushProperty("CorrelationId", record.CorrelationId));
		}

		if (record.AccountId is Guid accountId)
		{
			pushes.Add(LogContext.PushProperty("uid", accountId.ToString("D").ToUpperInvariant()));
		}

		PushIf(pushes, "Action", record.Action);
		PushIf(pushes, "TargetType", record.TargetType);
		if (record.TargetId is Guid targetId)
		{
			pushes.Add(LogContext.PushProperty("TargetId", targetId.ToString("D").ToUpperInvariant()));
		}

		PushIf(pushes, "AnchorType", record.AnchorType);
		if (record.AnchorId is Guid anchorId)
		{
			pushes.Add(LogContext.PushProperty("AnchorId", anchorId.ToString("D").ToUpperInvariant()));
		}

		PushIf(pushes, "Fields", record.Fields);

		PushIf(pushes, "Method", record.Method);
		PushIf(pushes, "Path", record.Path);
		if (record.StatusCode is int statusCode)
		{
			pushes.Add(LogContext.PushProperty("Status", statusCode));
		}

		PushIf(pushes, "EventCode", record.EventCode);
		PushIf(pushes, "Summary", record.Summary);
		if (!string.IsNullOrEmpty(record.SqlFacts) && !string.Equals(record.SqlFacts, "none", StringComparison.Ordinal))
		{
			pushes.Add(LogContext.PushProperty("SqlFacts", record.SqlFacts));
		}

		var detail = OperationalRecord.SingleLine(ConsoleLogText.SanitizeDetail(record.Detail));
		PushIf(pushes, "Detail", detail);
		return new PushScope(pushes);
	}

	private static void PushIf(List<IDisposable> pushes, string name, string? value)
	{
		if (!string.IsNullOrEmpty(value))
		{
			pushes.Add(LogContext.PushProperty(name, value));
		}
	}

	private static Serilog.Events.LogEventLevel ToSerilogLevel(LogLevel level)
	{
		return level switch
		{
			LogLevel.Trace => Serilog.Events.LogEventLevel.Verbose,
			LogLevel.Debug => Serilog.Events.LogEventLevel.Debug,
			LogLevel.Warning => Serilog.Events.LogEventLevel.Warning,
			LogLevel.Error => Serilog.Events.LogEventLevel.Error,
			LogLevel.Critical => Serilog.Events.LogEventLevel.Fatal,
			_ => Serilog.Events.LogEventLevel.Information
		};
	}

	private sealed class PushScope(List<IDisposable> pushes) : IDisposable
	{
		public void Dispose()
		{
			for (var index = pushes.Count - 1; index >= 0; index--)
			{
				pushes[index].Dispose();
			}
		}
	}
}
