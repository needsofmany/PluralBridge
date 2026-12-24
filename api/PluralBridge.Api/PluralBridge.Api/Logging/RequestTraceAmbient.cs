// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

namespace PluralBridge.Api.Logging;

/// <summary>
/// The HTTP trace identifier for the request that is currently executing.
/// </summary>
/// <remarks>
/// Account services read this when they log. A workflow correlation id is not stored here.
/// Outside an HTTP request the value is absent and logs omit TraceId.
/// </remarks>
internal static class RequestTraceAmbient
{
	private static readonly AsyncLocal<string?> Current = new();

	internal static string? TraceId => string.IsNullOrWhiteSpace(Current.Value) ? null : Current.Value;

	internal static IDisposable Begin(string? traceId)
	{
		var previous = Current.Value;
		Current.Value = string.IsNullOrWhiteSpace(traceId) ? null : traceId.Trim();
		return new Restore(previous);
	}

	private sealed class Restore(string? previous) : IDisposable
	{
		public void Dispose()
		{
			Current.Value = previous;
		}
	}
}
