// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Globalization;
using System.Reflection;
using Microsoft.AspNetCore.Http;
using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging;
using PluralBridge.Api;
using PluralBridge.Api.Account;
using PluralBridge.Api.Controllers;
using PluralBridge.Api.Logging;

namespace PluralBridge.Api.Tests;

public sealed class ConsoleLogTextTests
{
	private static readonly DateTimeOffset Stamp = new(2026, 11, 28, 15, 29, 7, TimeSpan.FromHours(-8));

	private static readonly Guid AccountId = Guid.Parse("9F5195F1-C609-D3FD-4BDA-9E6F57B34365");

	[Fact]
	public void Format_InformationAndErrorUseTheSameFieldOrder()
	{
		var previous = CultureInfo.CurrentCulture;
		CultureInfo.CurrentCulture = CultureInfo.GetCultureInfo("fr-FR");
		try
		{
			var information = ConsoleLogText.Format(Stamp, Sample(LogLevel.Information, "completed", null));
			var error = ConsoleLogText.Format(Stamp, Sample(LogLevel.Error, "failed", FailureDetail));

			Assert.StartsWith("[15:29:07 INF] Stage=data_access Outcome=completed ElapsedMs=557.062", information);
			Assert.StartsWith("[15:29:07 ERR] Stage=data_access Outcome=failed ElapsedMs=557.062", error);
			Assert.Contains("uid: 9F5195F1-C609-D3FD-4BDA-9E6F57B34365 TraceId: A:B", information);
			Assert.Contains("uid: 9F5195F1-C609-D3FD-4BDA-9E6F57B34365 TraceId: A:B", error);
			Assert.Equal("557.062", OperationalRecord.FormatElapsed(TimeSpan.FromTicks(5570620)));
			Assert.DoesNotContain("557,062", information);
			Assert.DoesNotContain("557,062", error);
			AssertLinesFit(information);
			AssertLinesFit(error);
		}
		finally
		{
			CultureInfo.CurrentCulture = previous;
		}
	}

	[Fact]
	public void Format_OmitsUidAndMovesALongTraceIdOntoItsOwnLine()
	{
		var traceId = "0HNQDGLOEJ598:00000045-extra-identifier-padding-for-wrap";
		var text = ConsoleLogText.Format(
			Stamp,
			Sample(LogLevel.Information, "completed", null) with { AccountId = null, TraceId = traceId });

		Assert.DoesNotContain("uid:", text);
		var flattened = string.Concat(text.Split(Environment.NewLine).Select(line => line.TrimStart()));
		Assert.Contains("TraceId:", flattened);
		Assert.Contains(traceId, flattened);
		AssertLinesFit(text);
		Assert.Contains(Environment.NewLine + ConsoleLogText.Indent + "TraceId:", text);
	}

	[Fact]
	public void Format_WrapsExceptionDetailWithoutDroppingLines()
	{
		var text = ConsoleLogText.Format(Stamp, Sample(LogLevel.Error, "failed", FailureDetail) with
		{
			EventCode = "PB-ACCESS-001",
			Summary = "Membership resolution failed",
			Method = "GET",
			Path = "/api/me",
			SqlFacts = "Number=0 Class=11 State=1"
		});

		Assert.Contains("PB-ACCESS-001 \u2014 Membership resolution failed", text);
		Assert.Contains("GET /api/me", text);
		Assert.Contains("SQL Number=0 Class=11 State=1", text);
		Assert.Contains("A severe error occurred on the current command.", text);
		Assert.Contains("Operation cancelled by user.", text);
		Assert.DoesNotContain("person@example.com", text);
		Assert.Contains("[redacted]", text);
		Assert.DoesNotContain("Password=secret", text);
		AssertLinesFit(text);
	}

	[Fact]
	public void FileMessage_StaysOneLineAndDropsARepeatedCorrelationId()
	{
		var record = Sample(LogLevel.Information, "completed", null) with { CorrelationId = "A:B" };
		var message = record.ToFileMessage();
		Assert.DoesNotContain("\n", message);
		Assert.DoesNotContain("CorrelationId=", message);
		Assert.StartsWith("Stage=data_access Outcome=completed ElapsedMs=557.062 TraceId=A:B", message);
	}

	[Fact]
	public void ApiRequest_DistinguishesCompletionFailureAndCancellation()
	{
		var context = new DefaultHttpContext();
		context.TraceIdentifier = "trace-1";
		context.Request.Method = "GET";
		context.Request.Path = "/api/me";
		context.Request.QueryString = new QueryString("?token=secret");
		context.Response.StatusCode = 200;
		var completed = ApiRequestCompletionMiddleware.CreateRecord(context, TimeSpan.FromMilliseconds(4), null);
		Assert.Equal("completed", completed.Outcome);
		Assert.Equal("/api/me", completed.Path);
		Assert.Null(completed.EventCode);

		context.Response.StatusCode = 500;
		var failed = ApiRequestCompletionMiddleware.CreateRecord(context, TimeSpan.FromMilliseconds(4), null);
		Assert.Equal("failed", failed.Outcome);
		Assert.Equal(LogLevel.Error, failed.Level);
		Assert.Equal("PB-API-001", failed.EventCode);

		context.RequestAborted = new CancellationToken(canceled: true);
		context.Response.StatusCode = 200;
		var cancelled = ApiRequestCompletionMiddleware.CreateRecord(
			context,
			TimeSpan.FromMilliseconds(4),
			new OperationCanceledException());
		Assert.Equal("cancelled", cancelled.Outcome);
		Assert.Equal(LogLevel.Information, cancelled.Level);
		Assert.Equal("PB-API-002", cancelled.EventCode);
		Assert.DoesNotContain("secret", cancelled.ToFileMessage());
	}

	[Fact]
	public async Task ApiMiddleware_WritesOneCompletionAndRethrowsCancellation()
	{
		var logger = new ListLogger();
		var calls = 0;
		var middleware = new ApiRequestCompletionMiddleware(_ =>
		{
			calls++;
			return Task.CompletedTask;
		}, logger);
		var context = new DefaultHttpContext();
		context.Request.Path = "/api/me";
		context.Response.StatusCode = 204;

		await middleware.InvokeAsync(context);
		await middleware.InvokeAsync(context);

		Assert.Equal(2, calls);
		Assert.Equal(2, logger.Messages.Count);
		Assert.All(logger.Messages, message => Assert.Contains("Stage=api_request Outcome=completed", message));

		var cancelling = new ApiRequestCompletionMiddleware(_ => throw new OperationCanceledException(), logger);
		var aborted = new DefaultHttpContext();
		aborted.Request.Method = "GET";
		aborted.Request.Path = "/api/members";
		aborted.RequestAborted = new CancellationToken(canceled: true);
		logger.Messages.Clear();
		await Assert.ThrowsAsync<OperationCanceledException>(() => cancelling.InvokeAsync(aborted));
		var cancelled = Assert.Single(logger.Messages);
		Assert.Contains("Outcome=cancelled", cancelled);
		Assert.Contains("Method=GET", cancelled);
		Assert.Contains("Path=/api/members", cancelled);
	}

	[Fact]
	public void AccountWorkflow_LogsExistingUserAndRegistrationWithoutPersonalValues()
	{
		var password = AccountWorkflowLog.ContinuationRecords("trace-a", LoginContinuationKind.Password);
		Assert.Equal(["started", "existing_account", "password_step"], password.Select(record => record.Outcome).ToArray());

		var registration = AccountWorkflowLog.ContinuationRecords("trace-b", LoginContinuationKind.Registration);
		Assert.Equal(["started", "registration_path"], registration.Select(record => record.Outcome).ToArray());

		var signedIn = AccountWorkflowLog.FromAuditRecord(new AccountAuditCommand(
			AccountAuditEvents.LoginSucceeded,
			AccountOutcomes.Succeeded,
			AccountReasonCodes.None,
			AccountId,
			AccountId,
			null,
			null,
			"trace-c",
			"api",
			"person@example.com",
			"{\"email\":\"person@example.com\"}"));
		var text = ConsoleLogText.Format(Stamp, signedIn);
		Assert.Contains("Stage=sign_in Outcome=succeeded", text);
		Assert.Contains("account.login.succeeded", text);
		Assert.Contains("uid: 9F5195F1-C609-D3FD-4BDA-9E6F57B34365", text);
		Assert.DoesNotContain("person@", text);
		Assert.DoesNotContain("email", text, StringComparison.OrdinalIgnoreCase);

		var created = AccountWorkflowLog.FromAuditRecord(new AccountAuditCommand(
			AccountAuditEvents.RegistrationCreated,
			AccountOutcomes.Succeeded,
			AccountReasonCodes.None,
			AccountId,
			AccountId,
			null,
			null,
			"trace-d",
			"api",
			Globals.accountOperationRegistration,
			null));
		Assert.Equal("registration", created.Stage);
		Assert.Equal("committed", created.Outcome);
		Assert.Equal("add", created.Action);
		Assert.Equal(OperationalRecord.InstantaneousElapsed, AccountWorkflowLog.ContinuationRecords("trace-a", LoginContinuationKind.Password)[0].ElapsedMs);

		var resent = AccountWorkflowLog.FromAuditRecord(new AccountAuditCommand(
			AccountAuditEvents.CodeIssued,
			AccountOutcomes.Succeeded,
			AccountReasonCodes.None,
			AccountId,
			AccountId,
			null,
			null,
			"trace-e",
			"api",
			Globals.accountOperationRegistrationResend,
			null));
		Assert.Equal("verification", resent.Stage);
		Assert.Equal("resent", resent.Outcome);
		AssertLinesFit(ConsoleLogText.Format(Stamp, resent));
	}

	[Fact]
	public void WorkflowAndMutation_KeepTraceWorkflowAndElapsedDistinct()
	{
		using var trace = RequestTraceAmbient.Begin("0HNQDGLOEJ598:00000045");
		using var timing = WorkflowTiming.Begin();
		var workflowId = "workflow-9f5195f1c609d3fd4bda9e6f57b34365";
		var committed = AccountWorkflowLog.FromAuditRecord(new AccountAuditCommand(
			AccountAuditEvents.PasswordChangeCompleted,
			AccountOutcomes.Succeeded,
			AccountReasonCodes.None,
			AccountId,
			AccountId,
			null,
			null,
			workflowId,
			"api",
			"password",
			"{\"password\":\"secret-value\"}"));
		Assert.Equal("0HNQDGLOEJ598:00000045", committed.TraceId);
		Assert.Equal(workflowId, committed.WorkflowId);
		Assert.NotEqual(committed.TraceId, committed.WorkflowId);
		Assert.Equal("committed", committed.Outcome);
		Assert.Equal("Password", committed.Fields);
		Assert.DoesNotContain("secret-value", committed.ToFileMessage());
		Assert.Matches(@"^\d+\.\d{3}$", committed.ElapsedMs);

		var rolledBack = AccountWorkflowLog.FromAuditRecord(new AccountAuditCommand(
			AccountAuditEvents.PasswordChangeRejected,
			AccountOutcomes.Failed,
			AccountReasonCodes.StorageFailed,
			AccountId,
			AccountId,
			null,
			null,
			workflowId,
			"api",
			"password",
			null));
		Assert.Equal("rolled_back", rolledBack.Outcome);
		Assert.Equal(LogLevel.Error, rolledBack.Level);

		var anchorId = Guid.Parse("826D77CF-8B1A-A301-4EFE-1113E5A17E88");
		var memberId = Guid.Parse("11111111-2222-3333-4444-555555555555");
		var prepared = new AnchorMemberProfileSave.PreparedSave(
			"system",
			anchorId,
			true,
			"Secret Name",
			true,
			"they/them",
			false,
			null,
			false,
			null);
		var fields = MutationLog.ProfileFields(prepared, null, true, false);
		Assert.Equal("DisplayName,Pronouns,Avatar", fields);
		Assert.DoesNotContain("Secret", fields);
		Assert.DoesNotContain("they/them", fields);
		var profile = MutationLog.Profile("committed", AccountId, memberId, prepared, null, true, false, TimeSpan.FromMilliseconds(12));
		var rejected = MutationLog.Profile("rejected", AccountId, memberId, prepared, null, false, false, null);
		Assert.Equal("rejected", rejected.Outcome);
		Assert.Equal(OperationalRecord.InstantaneousElapsed, rejected.ElapsedMs);
		var text = ConsoleLogText.Format(Stamp, profile with { TraceId = "0HNQDGLOEJ598:00000045", WorkflowId = workflowId });
		Assert.Contains("ElapsedMs=12.000", text);
		Assert.Contains("Action=edit", text);
		Assert.Contains(anchorId.ToString("D").ToUpperInvariant(), text);
		Assert.Contains(memberId.ToString("D").ToUpperInvariant(), text);
		var joined = string.Concat(text.Split(Environment.NewLine).Select(line => line.TrimStart()));
		Assert.Contains("TraceId:", joined);
		Assert.Contains("0HNQDGLOEJ598:00000045", joined);
		Assert.Contains("WorkflowId:", joined);
		Assert.Contains(workflowId, joined);
		Assert.DoesNotContain("Secret", text);
		Assert.DoesNotContain("they/them", text);
		AssertLinesFit(text);

		using var outside = RequestTraceAmbient.Begin(null);
		var omitted = AccountWorkflowLog.ContinuationRecords(workflowId, LoginContinuationKind.Registration)[0];
		Assert.Null(omitted.TraceId);
		Assert.Equal(workflowId, omitted.WorkflowId);
		Assert.Equal(OperationalRecord.InstantaneousElapsed, omitted.ElapsedMs);
		Assert.DoesNotContain("TraceId:", ConsoleLogText.Format(Stamp, omitted));
	}

	[Fact]
	public void FrontingAndAutocommit_ClassifyCommitRollbackAndUncertainty()
	{
		var anchorId = Guid.Parse("826D77CF-8B1A-A301-4EFE-1113E5A17E88");
		var memberId = Guid.Parse("11111111-2222-3333-4444-555555555555");
		var unchanged = MutationLog.Fronting(
			"unchanged",
			AccountId,
			memberId,
			"system",
			anchorId,
			requestedFronting: true,
			intervalChanged: false,
			TimeSpan.Zero);
		Assert.Equal("unchanged", unchanged.Outcome);
		Assert.Equal("fronting", unchanged.Action);
		Assert.Equal("Requested=fronting", unchanged.Detail);
		Assert.Equal(OperationalRecord.InstantaneousElapsed, unchanged.ElapsedMs);
		Assert.DoesNotContain("fronting_started", unchanged.ToFileMessage());
		Assert.DoesNotContain("fronting_stopped", unchanged.ToFileMessage());

		var started = MutationLog.Fronting(
			"committed",
			AccountId,
			memberId,
			"system",
			anchorId,
			true,
			true,
			TimeSpan.FromMilliseconds(12));
		Assert.Equal("committed", started.Outcome);
		Assert.Equal("fronting_started", started.Action);
		var stopped = MutationLog.Fronting("committed", AccountId, memberId, "system", anchorId, false, true, TimeSpan.FromMilliseconds(4));
		Assert.Equal("fronting_stopped", stopped.Action);
		Assert.Equal("Requested=not_fronting", stopped.Detail);

		var rolledBack = MutationLog.Fronting(
			MutationLog.ClassifyTransactionalFailure(new InvalidOperationException("rollback completed separately"), true),
			AccountId,
			memberId,
			"system",
			anchorId,
			true,
			false,
			TimeSpan.FromMilliseconds(3));
		Assert.Equal("rolled_back", rolledBack.Outcome);
		Assert.Equal("fronting", rolledBack.Action);
		Assert.DoesNotContain("fronting_started", rolledBack.ToFileMessage());

		Assert.Equal("uncertain", MutationLog.ClassifyTransactionalFailure(CreateSqlException(547, 1, 16, "constraint"), false));
		Assert.Equal("failed", MutationLog.ClassifyAutocommitFailure(CreateSqlException(547, 1, 16, "constraint")));
		Assert.Equal("uncertain", MutationLog.ClassifyAutocommitFailure(CreateSqlException(-2, 0, 11, "timeout")));
		Assert.Equal("uncertain", MutationLog.ClassifyAutocommitFailure(CreateSqlException(53, 0, 20, "network")));
		Assert.Equal("failed", MutationLog.ClassifyAutocommitFailure(new AggregateException(CreateSqlException(547, 1, 16, "constraint"))));
		Assert.Equal("uncertain", MutationLog.ClassifyAutocommitFailure(new AggregateException(CreateSqlException(53, 0, 20, "network"))));
		Assert.Equal("uncertain", MutationLog.ClassifyAutocommitFailure(new TimeoutException()));
		Assert.Equal("uncertain", MutationLog.ClassifyAutocommitFailure(new IOException("closed")));
		Assert.Equal("uncertain", MutationLog.ClassifyAutocommitFailure(new OperationCanceledException()));
		Assert.Equal("failed", MutationLog.ClassifyAutocommitFailure(new InvalidDataException("before the command")));

		var audit = MutationLog.MemberAuditFailure(
			"add",
			AccountId,
			memberId,
			anchorId,
			"system",
			CreateSqlException(208, 1, 16, "audit table missing"),
			TimeSpan.FromMilliseconds(9));
		Assert.Equal("audit", audit.Stage);
		Assert.Equal("failed", audit.Outcome);
		Assert.Equal("committed", MutationLog.MemberChange("committed", "add", AccountId, memberId, anchorId, "system", "DisplayName", TimeSpan.FromMilliseconds(8)).Outcome);
		Assert.Contains("CommitStatus=committed", audit.ToFileMessage());
		Assert.DoesNotContain("rolled_back", audit.ToFileMessage());
		Assert.Contains("Number=208", audit.ToFileMessage());
		Assert.DoesNotContain("audit table missing", audit.ToFileMessage());

		var text = ConsoleLogText.Format(Stamp, unchanged with { TraceId = "0HNQDGLOEJ598:00000045" });
		Assert.Contains("Outcome=unchanged", text);
		Assert.Contains("ElapsedMs=0.000", text);
		Assert.Contains(memberId.ToString("D").ToUpperInvariant(), text);
		AssertLinesFit(text);
		AssertLinesFit(ConsoleLogText.Format(Stamp, started));
		AssertLinesFit(ConsoleLogText.Format(Stamp, audit));
	}

	private static SqlException CreateSqlException(int number, byte state, byte errorClass, string message)
	{
		var constructor = typeof(SqlError).GetConstructor(
			BindingFlags.Instance | BindingFlags.NonPublic,
			binder: null,
			new[] { typeof(int), typeof(byte), typeof(byte), typeof(string), typeof(string), typeof(string), typeof(int), typeof(Exception) },
			modifiers: null)
			?? throw new InvalidOperationException("SqlError constructor could not be found.");
		var error = constructor.Invoke(new object?[] { number, state, errorClass, "fixture", message, string.Empty, 0, null });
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
		return (SqlException)create.Invoke(null, new object?[] { collection, "16.0.0", Guid.Empty, null, null })!;
	}

	private static OperationalRecord Sample(LogLevel level, string outcome, string? detail)
	{
		return new OperationalRecord(
			"data_access",
			outcome,
			"557.062",
			"A:B",
			"other",
			AccountId,
			null,
			null,
			null,
			null,
			null,
			null,
			detail,
			level);
	}

	private const string FailureDetail =
		"A severe error occurred on the current command.\nOperation cancelled by user.\nPassword=secret\nperson@example.com";

	private static void AssertLinesFit(string text)
	{
		foreach (var line in text.Split(Environment.NewLine))
		{
			Assert.True(line.Length <= ConsoleLogText.Columns, line);
			if (!line.StartsWith("[15:29:07 ", StringComparison.Ordinal))
			{
				Assert.StartsWith(ConsoleLogText.Indent, line);
			}
		}
	}

	private sealed class ListLogger : ILogger
	{
		internal List<string> Messages { get; } = [];

		public IDisposable? BeginScope<TState>(TState state) where TState : notnull => null;

		public bool IsEnabled(LogLevel logLevel) => true;

		public void Log<TState>(LogLevel logLevel, EventId eventId, TState state, Exception? exception, Func<TState, Exception?, string> formatter)
		{
			Messages.Add(formatter(state, exception));
		}
	}
}
