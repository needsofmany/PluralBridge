// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.AspNetCore.Http;
using Microsoft.Extensions.Logging;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests;

public sealed class RequestTraceContextTests
{
	public RequestTraceContextTests()
	{
		RequestTraceContext.DetailedRequestTracing = true;
	}

	[Fact]
	public void Create_WithTraceIdAndCorrelationId_KeepsBothValues()
	{
		var requestTrace = RequestTraceContext.Create(
			"trace-123",
			"correlation-456",
			new DateTimeOffset(2026, 6, 21, 0, 0, 0, TimeSpan.Zero));

		Assert.Equal("trace-123", requestTrace.TraceId);
		Assert.Equal("correlation-456", requestTrace.CorrelationId);
	}

	[Fact]
	public void Create_WithoutCorrelationId_ReusesTraceId()
	{
		var requestTrace = RequestTraceContext.Create(
			"trace-123",
			null,
			new DateTimeOffset(2026, 6, 21, 0, 0, 0, TimeSpan.Zero));

		Assert.Equal("trace-123", requestTrace.TraceId);
		Assert.Equal("trace-123", requestTrace.CorrelationId);
	}

	[Fact]
	public void LogStage_EmitsTraceIdCorrelationIdAndStageName()
	{
		var logger = new CapturingLogger();
		var requestTrace = RequestTraceContext.Create(
			"trace-123",
			"correlation-456",
			new DateTimeOffset(2026, 6, 21, 0, 0, 0, TimeSpan.Zero));

		requestTrace.LogStage(
			logger,
			"authorization_check",
			"allowed",
			TimeSpan.FromMilliseconds(12));

		var message = Assert.Single(logger.Messages);

		Assert.StartsWith("Stage=authorization_check Outcome=allowed", message);
		Assert.Contains("TraceId=trace-123", message);
		Assert.Contains("CorrelationId=correlation-456", message);
		Assert.Contains("Stage=authorization_check", message);
		Assert.Contains("Outcome=allowed", message);
		Assert.Contains("ElapsedMs=12.000", message);
		Assert.DoesNotContain("Method=", message);
		Assert.DoesNotContain("Path=", message);
	}

	[Fact]
	public void LogStage_OmitsDuplicateCorrelationIdAndSkipsDetailWhenTracingIsOff()
	{
		var logger = new CapturingLogger();
		var requestTrace = RequestTraceContext.Create("trace-123", "trace-123");
		requestTrace.LogStage(logger, "data_access", "completed", TimeSpan.FromMilliseconds(12));
		var detailed = Assert.Single(logger.Messages);
		Assert.Contains("TraceId=trace-123", detailed);
		Assert.DoesNotContain("CorrelationId=", detailed);

		RequestTraceContext.DetailedRequestTracing = false;
		logger.Messages.Clear();
		requestTrace.LogStage(logger, "data_access", "completed", TimeSpan.FromMilliseconds(12));
		Assert.Empty(logger.Messages);

		requestTrace.LogStage(logger, "membership_resolution", "failed", TimeSpan.FromMilliseconds(12));
		var failed = Assert.Single(logger.Messages);
		Assert.Contains("Stage=membership_resolution", failed);
		Assert.Contains("Outcome=failed", failed);
		Assert.Contains("EventCode=PB-ACCESS-001", failed);
		Assert.Contains("ElapsedMs=12.000", failed);
	}

	[Fact]
	public void LogStage_IncludesMethodAndPathAndDropsTheQueryString()
	{
		var context = new DefaultHttpContext();
		context.TraceIdentifier = "trace-123";
		context.Request.Method = "GET";
		context.Request.Path = "/api/me";
		context.Request.QueryString = new QueryString("?token=secret&email=person@example.com");
		context.Request.Headers["X-Correlation-ID"] = "correlation-456";

		var logger = new CapturingLogger();
		var requestTrace = RequestTraceContext.Create(context);

		requestTrace.LogStage(logger, "account_resolution", "started");

		var message = Assert.Single(logger.Messages);

		Assert.Contains("Method=GET", message);
		Assert.Contains("Path=/api/me", message);
		Assert.Contains("CorrelationId=correlation-456", message);
		Assert.DoesNotContain("?", message);
		Assert.DoesNotContain("token", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("secret", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("email", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("person@example.com", message, StringComparison.OrdinalIgnoreCase);
	}

	[Fact]
	public void NormalizeRequestPath_RemovesQueryAndFragment()
	{
		Assert.Equal("/api/me", RequestTraceContext.NormalizeRequestPath("/api/me?access_token=abc#section"));
		Assert.Equal(string.Empty, RequestTraceContext.NormalizeRequestPath("  "));
	}

	[Fact]
	public void LogStage_DoesNotIncludeSensitiveFields()
	{
		var logger = new CapturingLogger();
		var requestTrace = RequestTraceContext.Create(
			"trace-123",
			"correlation-456",
			new DateTimeOffset(2026, 6, 21, 0, 0, 0, TimeSpan.Zero));

		requestTrace.LogStage(
			logger,
			"data_access",
			"completed",
			TimeSpan.FromMilliseconds(12));

		var message = Assert.Single(logger.Messages);

		Assert.DoesNotContain("Email", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("DisplayName", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("MemberName", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("Note", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("CustomField", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("Avatar", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("RawPayload", message, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("Exception", message, StringComparison.OrdinalIgnoreCase);
	}

	private sealed class CapturingLogger : ILogger
	{
		internal List<string> Messages { get; } = [];

		public IDisposable? BeginScope<TState>(TState state)
			where TState : notnull
		{
			return null;
		}

		public bool IsEnabled(LogLevel logLevel)
		{
			return true;
		}

		public void Log<TState>(
			LogLevel logLevel,
			EventId eventId,
			TState state,
			Exception? exception,
			Func<TState, Exception?, string> formatter)
		{
			Messages.Add(formatter(state, exception));
		}
	}
}
