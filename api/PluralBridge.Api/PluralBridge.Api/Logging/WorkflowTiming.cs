// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Diagnostics;

namespace PluralBridge.Api.Logging;

/// <summary>
/// Measures one account operation from the start of the service method until a later workflow log.
/// </summary>
/// <remarks>
/// Decision points that are not this measured interval use <see cref="OperationalRecord.InstantaneousElapsed"/>.
/// The clock does not include time the user spends on a screen before the request arrives.
/// </remarks>
internal static class WorkflowTiming
{
	private static readonly AsyncLocal<Stopwatch?> Current = new();

	internal static IDisposable Begin()
	{
		var previous = Current.Value;
		Current.Value = Stopwatch.StartNew();
		return new Restore(previous);
	}

	internal static string ElapsedOrInstant()
	{
		return OperationalRecord.FormatElapsed(Current.Value?.Elapsed);
	}

	private sealed class Restore(Stopwatch? previous) : IDisposable
	{
		public void Dispose()
		{
			Current.Value = previous;
		}
	}
}
