// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using PluralBridge.Api.Logging;

namespace PluralBridge.Api.Controllers
{
	/// <summary>
	/// Safe Level 1 facts for one request. The logged path has no query string.
	/// </summary>
	internal sealed class RequestTraceContext
	{
		internal const string Level1TraceEvent = Globals.traceLevel;

		/// <summary>
		/// Ctor
		/// </summary>
		/// <param name="traceId">The request trace identifier, or null to create one.</param>
		/// <param name="correlationId">The request correlation identifier, or null to reuse TraceId.</param>
		/// <param name="requestStartedAtUtc">The request start timestamp, or null to use the current UTC time.</param>
		/// <param name="httpMethod">The HTTP method without a query string.</param>
		/// <param name="requestPath">The request path without a query string.</param>
		private RequestTraceContext(
			string traceId,
			string correlationId,
			DateTimeOffset requestStartedAtUtc,
			string httpMethod,
			string requestPath)
		{
			TraceId = traceId;
			CorrelationId = correlationId;
			RequestStartedAtUtc = requestStartedAtUtc;
			HttpMethod = httpMethod;
			RequestPath = requestPath;
		}

		internal string TraceId { get; }

		internal string CorrelationId { get; }

		internal DateTimeOffset RequestStartedAtUtc { get; }

		internal string HttpMethod { get; }

		internal string RequestPath { get; }

		internal Guid? AccountId { get; private set; }

		/// <summary>
		/// Detailed stage timing is off until configuration turns it on. Failed stages still log.
		/// </summary>
		internal static bool DetailedRequestTracing { get; set; }

		internal void RememberAccount(Guid accountId)
		{
			AccountId = accountId;
		}

		/// <summary>
		/// Creates a safe Level 1 diagnostic trace context for the current request spine.
		/// </summary>
		/// <param name="traceId">The request trace identifier, or null to create one.</param>
		/// <param name="correlationId">The request correlation identifier, or null to reuse TraceId.</param>
		/// <param name="requestStartedAtUtc">The request start timestamp, or null to use the current UTC time.</param>
		/// <param name="httpMethod">The HTTP method, or null when the caller has no request.</param>
		/// <param name="requestPath">The request path. A query string or fragment on this value is removed.</param>
		/// <returns>A safe Level 1 diagnostic trace context.</returns>
		internal static RequestTraceContext Create(
			string? traceId = null,
			string? correlationId = null,
			DateTimeOffset? requestStartedAtUtc = null,
			string? httpMethod = null,
			string? requestPath = null)
		{
			var resolvedTraceId = string.IsNullOrWhiteSpace(traceId)
				? Guid.NewGuid().ToString("N")
				: traceId.Trim();

			var resolvedCorrelationId = string.IsNullOrWhiteSpace(correlationId)
				? resolvedTraceId
				: correlationId.Trim();

			return new RequestTraceContext(
				resolvedTraceId,
				resolvedCorrelationId,
				requestStartedAtUtc ?? DateTimeOffset.UtcNow,
				NormalizeToken(httpMethod),
				NormalizeRequestPath(requestPath));
		}

		/// <summary>
		/// Creates a trace for the current HTTP request. The path is <see cref="PathString"/> only.
		/// </summary>
		/// <param name="httpContext">The current HTTP context.</param>
		/// <returns>A safe Level 1 diagnostic trace context.</returns>
		internal static RequestTraceContext Create(HttpContext httpContext)
		{
			ArgumentNullException.ThrowIfNull(httpContext);

			var correlationId = httpContext.Request.Headers.TryGetValue(Globals.correlationID, out var correlationHeader)
				? correlationHeader.ToString()
				: null;

			return Create(
				httpContext.TraceIdentifier,
				correlationId,
				httpMethod: httpContext.Request.Method,
				requestPath: httpContext.Request.Path.Value);
		}

		/// <summary>
		/// Removes a query string and fragment from a path value.
		/// </summary>
		/// <param name="requestPath">The path, which may incorrectly include a query string.</param>
		/// <returns>The path without a query string or fragment.</returns>
		internal static string NormalizeRequestPath(string? requestPath)
		{
			if (string.IsNullOrWhiteSpace(requestPath))
			{
				return string.Empty;
			}

			var path = requestPath.Trim();
			var queryIndex = path.IndexOf('?');
			if (queryIndex >= 0)
			{
				path = path[..queryIndex];
			}

			var fragmentIndex = path.IndexOf('#');
			if (fragmentIndex >= 0)
			{
				path = path[..fragmentIndex];
			}

			return path;
		}

		/// <summary>
		/// Emits one safe Level 1 diagnostic trace fact for a request-spine stage.
		/// </summary>
		/// <param name="logger">The logger receiving the trace fact.</param>
		/// <param name="stageName">The safe request-spine stage name.</param>
		/// <param name="outcome">The safe stage outcome.</param>
		/// <param name="elapsed">The optional stage elapsed time.</param>
		/// <param name="failure">The stage failure. Its message is sanitized before it is logged.</param>
		internal void LogStage(
			ILogger logger,
			string stageName,
			string outcome,
			TimeSpan? elapsed = null,
			Exception? failure = null)
		{
			ArgumentNullException.ThrowIfNull(logger);

			if (string.IsNullOrWhiteSpace(stageName))
			{
				throw new ArgumentException(Globals.stageNameRequired, nameof(stageName));
			}

			if (string.IsNullOrWhiteSpace(outcome))
			{
				throw new ArgumentException(Globals.outcomeRequired, nameof(outcome));
			}

			var stage = stageName.Trim();
			var stageOutcome = outcome.Trim();
			var required = stageOutcome is "failed" || stage == nameof(LogStageParts.error_path);
			if (!required && !DetailedRequestTracing)
			{
				return;
			}

			string? eventCode = null;
			string? summary = null;
			if (stage == "membership_resolution" && stageOutcome == "failed")
			{
				eventCode = "PB-ACCESS-001";
				summary = "Membership resolution failed";
			}
			else if (stage == "account_resolution" && stageOutcome == "failed")
			{
				eventCode = "PB-ACCESS-002";
				summary = "Account resolution failed";
			}
			else if (required)
			{
				eventCode = "PB-ACCESS-003";
				summary = "Request stage failed";
			}

			var sqlFacts = failure is null ? null : HostProcessDiagnostics.FormatSqlFacts(failure);
			OperationalLog.Write(
				logger,
				new OperationalRecord(
					stage,
					stageOutcome,
					OperationalRecord.FormatElapsed(elapsed),
					TraceId,
					CorrelationId,
					AccountId,
					HttpMethod,
					RequestPath,
					null,
					eventCode,
					summary,
					sqlFacts,
					failure is null ? null : failure.Message,
					required ? LogLevel.Error : LogLevel.Information));
		}

		private static string NormalizeToken(string? value)
		{
			return string.IsNullOrWhiteSpace(value) ? string.Empty : value.Trim();
		}
	}
}