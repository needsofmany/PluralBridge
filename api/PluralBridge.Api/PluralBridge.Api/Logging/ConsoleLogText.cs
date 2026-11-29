// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Globalization;
using Microsoft.Extensions.Logging;

namespace PluralBridge.Api.Logging;

/// <summary>
/// Renders one operational record as 80-column console text.
/// </summary>
/// <remarks>
/// The first line is <c>[hh:mm:ss XXX] Stage= Outcome= ElapsedMs=</c>.
/// Continuation lines use the same indent as the first field.
/// A hard process kill can still cut a line off. This text does not identify an earlier exit.
/// </remarks>
internal static class ConsoleLogText
{
	internal const int Columns = 80;

	internal static readonly string Indent = new(' ', "[00:00:00 INF] ".Length);

	internal static string Format(DateTimeOffset timestamp, OperationalRecord record)
	{
		var prefix = $"[{timestamp.ToString("HH:mm:ss", CultureInfo.InvariantCulture)} {LevelToken(record.Level)}] ";
		var lines = new List<string>();
		AddWrapped(lines, FirstLine(record), prefix);
		AddIdentifiers(lines, record);
		if (!string.IsNullOrEmpty(record.EventCode) || !string.IsNullOrEmpty(record.Summary))
		{
			AddWrapped(lines, EventLine(record), Indent);
		}

		var request = RequestLine(record);
		if (!string.IsNullOrEmpty(request))
		{
			AddWrapped(lines, request, Indent);
		}

		foreach (var sql in SqlLines(record.SqlFacts))
		{
			AddWrapped(lines, sql, Indent);
		}

		foreach (var detail in DetailLines(record.Detail))
		{
			AddWrapped(lines, detail, Indent);
		}

		return string.Join(Environment.NewLine, lines);
	}

	internal static string LevelToken(LogLevel level)
	{
		return level switch
		{
			LogLevel.Trace => "VRB",
			LogLevel.Debug => "DBG",
			LogLevel.Information => "INF",
			LogLevel.Warning => "WRN",
			LogLevel.Error => "ERR",
			LogLevel.Critical => "FTL",
			_ => "INF"
		};
	}

	internal static string? SanitizeDetail(string? detail)
	{
		if (string.IsNullOrWhiteSpace(detail))
		{
			return null;
		}

		var kept = new List<string>();
		foreach (var raw in detail.Replace("\r\n", "\n", StringComparison.Ordinal).Split('\n'))
		{
			var line = raw.Trim();
			if (line.Length == 0)
			{
				continue;
			}

			kept.Add(LooksSensitive(line) ? "[redacted]" : line);
		}

		return kept.Count == 0 ? null : string.Join('\n', kept);
	}

	private static string FirstLine(OperationalRecord record)
	{
		return "Stage=" + record.Stage + " Outcome=" + record.Outcome + " ElapsedMs=" + record.ElapsedText;
	}

	private static void AddIdentifiers(List<string> lines, OperationalRecord record)
	{
		var parts = new List<string>();
		if (record.AccountId is Guid accountId)
		{
			parts.Add("uid: " + accountId.ToString("D").ToUpperInvariant());
		}

		if (!string.IsNullOrEmpty(record.TraceId))
		{
			parts.Add("TraceId: " + record.TraceId);
		}

		if (!string.IsNullOrEmpty(record.WorkflowId))
		{
			parts.Add("WorkflowId: " + record.WorkflowId);
		}

		Pack(lines, parts);
		var mutation = MutationLine(record);
		if (!string.IsNullOrEmpty(mutation))
		{
			AddWrapped(lines, mutation, Indent);
		}
	}

	private static void Pack(List<string> lines, List<string> parts)
	{
		var current = string.Empty;
		foreach (var part in parts)
		{
			if (part.Length > ContentWidth)
			{
				if (current.Length > 0)
				{
					lines.Add(Indent + current);
					current = string.Empty;
				}

				AddWrapped(lines, part, Indent);
				continue;
			}

			var candidate = current.Length == 0 ? part : current + " " + part;
			if (candidate.Length <= ContentWidth)
			{
				current = candidate;
				continue;
			}

			lines.Add(Indent + current);
			current = part;
		}

		if (current.Length > 0)
		{
			lines.Add(Indent + current);
		}
	}

	private static string? MutationLine(OperationalRecord record)
	{
		if (string.IsNullOrEmpty(record.Action) && string.IsNullOrEmpty(record.TargetType) && record.TargetId is null)
		{
			return null;
		}

		var parts = new List<string>();
		if (!string.IsNullOrEmpty(record.Action))
		{
			parts.Add("Action=" + record.Action);
		}

		if (!string.IsNullOrEmpty(record.TargetType) || record.TargetId is Guid)
		{
			parts.Add("Target=" + FormatReference(record.TargetType, record.TargetId));
		}

		if (!string.IsNullOrEmpty(record.AnchorType) || record.AnchorId is Guid)
		{
			parts.Add("Anchor=" + FormatReference(record.AnchorType, record.AnchorId));
		}

		if (!string.IsNullOrEmpty(record.Fields))
		{
			parts.Add("Fields=" + record.Fields);
		}

		return string.Join(' ', parts);
	}

	private static string FormatReference(string? type, Guid? id)
	{
		var typeText = string.IsNullOrEmpty(type) ? "unknown" : type;
		return id is Guid value ? typeText + ":" + value.ToString("D").ToUpperInvariant() : typeText;
	}

	private static string EventLine(OperationalRecord record)
	{
		if (string.IsNullOrEmpty(record.EventCode))
		{
			return record.Summary ?? string.Empty;
		}

		if (string.IsNullOrEmpty(record.Summary))
		{
			return record.EventCode;
		}

		return record.EventCode + " \u2014 " + record.Summary;
	}

	private static string? RequestLine(OperationalRecord record)
	{
		if (string.IsNullOrEmpty(record.Method) && string.IsNullOrEmpty(record.Path) && record.StatusCode is null)
		{
			return null;
		}

		var line = string.Empty;
		if (!string.IsNullOrEmpty(record.Method))
		{
			line = record.Method;
		}

		if (!string.IsNullOrEmpty(record.Path))
		{
			line = line.Length == 0 ? record.Path : line + " " + record.Path;
		}

		if (record.StatusCode is int statusCode)
		{
			var status = "Status=" + statusCode.ToString(CultureInfo.InvariantCulture);
			line = line.Length == 0 ? status : line + " " + status;
		}

		return line;
	}

	private static IEnumerable<string> SqlLines(string? sqlFacts)
	{
		if (string.IsNullOrWhiteSpace(sqlFacts) || string.Equals(sqlFacts, "none", StringComparison.Ordinal))
		{
			yield break;
		}

		foreach (var fact in sqlFacts.Split(';', StringSplitOptions.RemoveEmptyEntries | StringSplitOptions.TrimEntries))
		{
			yield return fact.StartsWith("SQL ", StringComparison.Ordinal) ? fact : "SQL " + fact;
		}
	}

	private static IEnumerable<string> DetailLines(string? detail)
	{
		var sanitized = SanitizeDetail(detail);
		if (sanitized is null)
		{
			yield break;
		}

		foreach (var line in sanitized.Split('\n'))
		{
			if (!string.IsNullOrWhiteSpace(line))
			{
				yield return line;
			}
		}
	}

	private static void AddWrapped(List<string> lines, string text, string prefix)
	{
		var width = Columns - prefix.Length;
		foreach (var piece in Wrap(text, width))
		{
			lines.Add(prefix + piece);
			prefix = Indent;
		}
	}

	internal static int ContentWidth => Columns - Indent.Length;

	internal static IReadOnlyList<string> Wrap(string text, int width)
	{
		if (text.Length <= width)
		{
			return [text];
		}

		var lines = new List<string>();
		var rest = text;
		while (rest.Length > width)
		{
			var breakAt = rest.LastIndexOf(' ', width);
			if (breakAt <= 0)
			{
				lines.Add(rest[..width]);
				rest = rest[width..];
				continue;
			}

			lines.Add(rest[..breakAt]);
			rest = rest[(breakAt + 1)..];
		}

		if (rest.Length > 0)
		{
			lines.Add(rest);
		}

		return lines;
	}

	private static bool LooksSensitive(string line)
	{
		return line.Contains("Password=", StringComparison.OrdinalIgnoreCase)
			|| line.Contains("Pwd=", StringComparison.OrdinalIgnoreCase)
			|| line.Contains("User ID=", StringComparison.OrdinalIgnoreCase)
			|| line.Contains("Bearer ", StringComparison.OrdinalIgnoreCase)
			|| line.Contains("Cookie=", StringComparison.OrdinalIgnoreCase)
			|| line.Contains('@', StringComparison.Ordinal)
			|| line.Contains('?', StringComparison.Ordinal);
	}
}
