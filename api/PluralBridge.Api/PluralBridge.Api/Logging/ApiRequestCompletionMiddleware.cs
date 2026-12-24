// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Diagnostics;
using System.Security.Claims;
using Microsoft.Extensions.Logging;
using PluralBridge.Api;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Logging;

/// <summary>
/// Writes one <c>api_request</c> completion for each API call. It does not change the response or the cancellation token.
/// </summary>
internal sealed class ApiRequestCompletionMiddleware
{
	private readonly RequestDelegate _next;
	private readonly ILogger _logger;

	public ApiRequestCompletionMiddleware(RequestDelegate next, ILogger<ApiRequestCompletionMiddleware> logger)
		: this(next, (ILogger)logger)
	{
	}

	internal ApiRequestCompletionMiddleware(RequestDelegate next, ILogger logger)
	{
		_next = next;
		_logger = logger;
	}

	public async Task InvokeAsync(HttpContext context)
	{
		using var requestTrace = RequestTraceAmbient.Begin(context.TraceIdentifier);
		if (!context.Request.Path.StartsWithSegments("/api"))
		{
			await _next(context);
			return;
		}

		var started = Stopwatch.StartNew();
		Exception? failure = null;
		try
		{
			await _next(context);
		}
		catch (Exception exception)
		{
			failure = exception;
			throw;
		}
		finally
		{
			started.Stop();
			OperationalLog.Write(_logger, CreateRecord(context, started.Elapsed, failure));
		}
	}

	internal static OperationalRecord CreateRecord(HttpContext context, TimeSpan elapsed, Exception? failure)
	{
		var cancelled = context.RequestAborted.IsCancellationRequested
			|| failure is OperationCanceledException;
		var status = context.Response.StatusCode;
		string outcome;
		LogLevel level;
		string? eventCode = null;
		string? summary = null;
		if (cancelled)
		{
			outcome = "cancelled";
			level = LogLevel.Information;
			eventCode = "PB-API-002";
			summary = "Request cancelled";
		}
		else if (failure is not null || status >= 400)
		{
			outcome = "failed";
			level = LogLevel.Error;
			eventCode = "PB-API-001";
			summary = "Request failed";
		}
		else
		{
			outcome = "completed";
			level = LogLevel.Information;
		}

		Guid? accountId = null;
		var accountValue = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
		if (Guid.TryParse(accountValue, out var parsed))
		{
			accountId = parsed;
		}

		var traceId = context.TraceIdentifier;
		string? correlationId = context.Request.Headers.TryGetValue(Globals.correlationID, out var header)
			? header.ToString()
			: null;
		var detail = failure is null ? null : ConsoleLogText.SanitizeDetail(failure.Message);

		return new OperationalRecord(
			"api_request",
			outcome,
			OperationalRecord.FormatElapsed(elapsed),
			traceId,
			correlationId,
			accountId,
			context.Request.Method,
			RequestTraceContext.NormalizeRequestPath(context.Request.Path.Value),
			status,
			eventCode,
			summary,
			failure is null ? null : HostProcessDiagnostics.FormatSqlFacts(failure),
			detail,
			level);
	}
}
