// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Globalization;
using Microsoft.Extensions.Logging;

namespace PluralBridge.Api.Logging;

/// <summary>
/// One operational log record. The file message is a single line. The console layout is separate.
/// </summary>
/// <remarks>
/// Empty identifiers are omitted. CorrelationId is omitted when it repeats TraceId.
/// ElapsedMs is always present. <c>0.000</c> means the event is a decision point with no measured work, not an estimated duration.
/// Detail newlines are stored as <c> | </c> so the file line stays one physical line.
/// </remarks>
internal sealed record OperationalRecord(
	string Stage,
	string Outcome,
	string? ElapsedMs,
	string? TraceId,
	string? CorrelationId,
	Guid? AccountId,
	string? Method,
	string? Path,
	int? StatusCode,
	string? EventCode,
	string? Summary,
	string? SqlFacts,
	string? Detail,
	LogLevel Level,
	string? WorkflowId = null,
	string? TargetType = null,
	Guid? TargetId = null,
	string? AnchorType = null,
	Guid? AnchorId = null,
	string? Action = null,
	string? Fields = null)
{
	internal const string DetailSeparator = " | ";

	internal const string InstantaneousElapsed = "0.000";

	/// <summary>
	/// Formats a measured duration. A null duration is the instantaneous marker <see cref="InstantaneousElapsed"/>.
	/// </summary>
	internal static string FormatElapsed(TimeSpan? elapsed)
	{
		if (elapsed is null)
		{
			return InstantaneousElapsed;
		}

		return elapsed.Value.TotalMilliseconds.ToString("0.000", CultureInfo.InvariantCulture);
	}

	internal string ElapsedText => string.IsNullOrEmpty(ElapsedMs) ? InstantaneousElapsed : ElapsedMs;

	internal static string? SingleLine(string? detail)
	{
		if (string.IsNullOrWhiteSpace(detail))
		{
			return null;
		}

		var parts = detail
			.Replace("\r\n", "\n", StringComparison.Ordinal)
			.Split('\n', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries);
		return parts.Length == 0 ? null : string.Join(DetailSeparator, parts);
	}

	internal string ToFileMessage()
	{
		var parts = new List<string>
		{
			"Stage=" + Stage,
			"Outcome=" + Outcome,
			"ElapsedMs=" + ElapsedText
		};

		if (!string.IsNullOrEmpty(TraceId))
		{
			parts.Add("TraceId=" + TraceId);
		}

		if (!string.IsNullOrEmpty(WorkflowId))
		{
			parts.Add("WorkflowId=" + WorkflowId);
		}

		if (!string.IsNullOrEmpty(CorrelationId)
			&& !string.Equals(CorrelationId, TraceId, StringComparison.Ordinal))
		{
			parts.Add("CorrelationId=" + CorrelationId);
		}

		if (AccountId is Guid accountId)
		{
			parts.Add("uid=" + accountId.ToString("D").ToUpperInvariant());
		}

		if (!string.IsNullOrEmpty(Action))
		{
			parts.Add("Action=" + Action);
		}

		if (!string.IsNullOrEmpty(TargetType))
		{
			parts.Add("TargetType=" + TargetType);
		}

		if (TargetId is Guid targetId)
		{
			parts.Add("TargetId=" + targetId.ToString("D").ToUpperInvariant());
		}

		if (!string.IsNullOrEmpty(AnchorType))
		{
			parts.Add("AnchorType=" + AnchorType);
		}

		if (AnchorId is Guid anchorId)
		{
			parts.Add("AnchorId=" + anchorId.ToString("D").ToUpperInvariant());
		}

		if (!string.IsNullOrEmpty(Fields))
		{
			parts.Add("Fields=" + Fields);
		}

		if (!string.IsNullOrEmpty(Method))
		{
			parts.Add("Method=" + Method);
		}

		if (!string.IsNullOrEmpty(Path))
		{
			parts.Add("Path=" + Path);
		}

		if (StatusCode is int statusCode)
		{
			parts.Add("Status=" + statusCode.ToString(CultureInfo.InvariantCulture));
		}

		if (!string.IsNullOrEmpty(EventCode))
		{
			parts.Add("EventCode=" + EventCode);
		}

		if (!string.IsNullOrEmpty(SqlFacts) && !string.Equals(SqlFacts, "none", StringComparison.Ordinal))
		{
			parts.Add("SqlFacts=" + SqlFacts);
		}

		if (!string.IsNullOrEmpty(Summary))
		{
			parts.Add("Summary=" + Summary);
		}

		var detail = SingleLine(Detail);
		if (!string.IsNullOrEmpty(detail))
		{
			parts.Add("Detail=" + detail);
		}

		return string.Join(' ', parts);
	}
}
