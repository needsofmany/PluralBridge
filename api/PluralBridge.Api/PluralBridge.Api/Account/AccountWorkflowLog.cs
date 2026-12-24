// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.Extensions.Logging;
using PluralBridge.Api.Logging;

using PluralBridge.Api;

namespace PluralBridge.Api.Account;

/// <summary>
/// One log record for an account transition that the application already implements.
/// </summary>
/// <remarks>
/// Records use the existing audit event names as event codes. They do not include the typed identifier, password, code, or delivery address.
/// TraceId is the HTTP request trace when one is active. WorkflowId is the account-operation correlation. A decision point uses ElapsedMs 0.000.
/// Cookie lifetime expiry is not logged. The application does not observe an expired ticket except when a later request is rejected.
/// </remarks>
internal static class AccountWorkflowLog
{
	internal const string SignInStartedEvent = "account.sign_in.started";
	internal const string ExistingAccountEvent = "account.sign_in.existing_account";
	internal const string RegistrationPathEvent = "account.sign_in.registration_path";
	internal const string PasswordStepEvent = "account.sign_in.password_step";
	internal const string VerificationStepEvent = "account.sign_in.verification_step";

	internal static void SignInStarted(string workflowId)
	{
		Write(Record(workflowId, "sign_in", "started", SignInStartedEvent, "Sign-in started", null, null, instantaneous: true));
	}

	internal static IReadOnlyList<OperationalRecord> ContinuationRecords(string workflowId, LoginContinuationKind kind)
	{
		var records = new List<OperationalRecord>
		{
			Record(workflowId, "sign_in", "started", SignInStartedEvent, "Sign-in started", null, null, instantaneous: true)
		};

		if (kind == LoginContinuationKind.Registration)
		{
			records.Add(Record(workflowId, "sign_in", "registration_path", RegistrationPathEvent, "Registration path selected", null, null, instantaneous: true));
			return records;
		}

		if (kind == LoginContinuationKind.Password)
		{
			records.Add(Record(workflowId, "sign_in", "existing_account", ExistingAccountEvent, "Existing account selected", null, null, instantaneous: true));
			records.Add(Record(workflowId, "sign_in", "password_step", PasswordStepEvent, "Password step presented", null, null, instantaneous: true));
		}
		else if (kind == LoginContinuationKind.VerificationCode)
		{
			records.Add(Record(workflowId, "sign_in", "existing_account", ExistingAccountEvent, "Existing account selected", null, null, instantaneous: true));
			records.Add(Record(workflowId, "sign_in", "verification_step", VerificationStepEvent, "Verification step presented", null, null, instantaneous: true));
		}

		return records;
	}

	internal static void ContinuationSelected(string traceId, LoginContinuationKind kind)
	{
		foreach (var record in ContinuationRecords(traceId, kind))
		{
			Write(record);
		}
	}

	internal static void FromAudit(AccountAuditCommand command)
	{
		Write(FromAuditRecord(command));
	}

	internal static OperationalRecord FromAuditRecord(AccountAuditCommand command)
	{
		var outcome = command.Outcome;
		var summary = command.EventName;
		if (command.EventName == AccountAuditEvents.CodeIssued
			&& string.Equals(command.SafeSubject, Globals.accountOperationRegistrationResend, StringComparison.Ordinal))
		{
			outcome = "resent";
			summary = "Verification code resent";
		}
		else if (command.EventName == AccountAuditEvents.CodeIssued)
		{
			outcome = "sent";
			summary = "Verification code sent";
		}
		else if (command.EventName == AccountAuditEvents.CodeAccepted)
		{
			outcome = "accepted";
			summary = "Verification code accepted";
		}
		else if (command.EventName == AccountAuditEvents.CodeRejected
			&& string.Equals(command.ReasonCode, AccountReasonCodes.ExpiredCode, StringComparison.Ordinal))
		{
			outcome = "expired";
			summary = "Verification code expired";
		}
		else if (command.EventName == AccountAuditEvents.CodeRejected)
		{
			outcome = "rejected";
			summary = "Verification code rejected";
		}
		else if (command.EventName == AccountAuditEvents.RegistrationCreated)
		{
			outcome = "completed";
			summary = "Registration completed";
		}
		else if (command.EventName == AccountAuditEvents.RegistrationRejected
			|| command.EventName == AccountAuditEvents.RegistrationVerificationRejected)
		{
			outcome = "failed";
			summary = "Registration failed";
		}
		else if (command.EventName == AccountAuditEvents.LoginSucceeded)
		{
			outcome = "succeeded";
			summary = "Sign-in succeeded";
		}
		else if (command.EventName == AccountAuditEvents.LoginRejected)
		{
			outcome = "failed";
			summary = "Sign-in failed";
		}
		else if (command.EventName == AccountAuditEvents.LogoutSucceeded)
		{
			outcome = "completed";
			summary = "Sign-out completed";
		}
		else if (command.EventName == AccountAuditEvents.UsernameRecoveryCompleted)
		{
			summary = "Username recovery completed";
		}
		else if (command.EventName == AccountAuditEvents.PasswordResetCompleted)
		{
			summary = "Password reset completed";
		}
		else if (command.EventName == AccountAuditEvents.PasswordResetRequested
			|| command.EventName == AccountAuditEvents.UsernameRecoveryRequested)
		{
			summary = "Recovery requested";
		}

		var reason = IsSafeToken(command.ReasonCode) && command.ReasonCode != AccountReasonCodes.None
			? command.ReasonCode
			: null;
		var record = Record(
			command.CorrelationId,
			StageFor(command.EventName),
			outcome,
			command.EventName,
			summary,
			command.TargetAccountId ?? command.ActorAccountId,
			reason,
			instantaneous: false);
		return ApplyAccountMutation(command, record);
	}

	internal static OperationalRecord SignOutRecord(string traceId, Guid? accountId, TimeSpan? elapsed)
	{
		return Record(null, "sign_out", "completed", AccountAuditEvents.LogoutSucceeded, "Sign-out completed", accountId, null, instantaneous: elapsed is null)
			with
			{
				TraceId = string.IsNullOrWhiteSpace(traceId) ? RequestTraceAmbient.TraceId : traceId,
				ElapsedMs = OperationalRecord.FormatElapsed(elapsed)
			};
	}

	internal static void WriteSignOut(string traceId, Guid? accountId, TimeSpan? elapsed)
	{
		Write(SignOutRecord(traceId, accountId, elapsed));
	}

	private static OperationalRecord ApplyAccountMutation(AccountAuditCommand command, OperationalRecord record)
	{
		var (action, fields, outcome) = command.EventName switch
		{
			AccountAuditEvents.PasswordChangeCompleted => ("edit", "Password", "committed"),
			AccountAuditEvents.PasswordChangeRejected when command.ReasonCode == AccountReasonCodes.StorageFailed => ("edit", "Password", "rolled_back"),
			AccountAuditEvents.PasswordChangeRejected => ("edit", "Password", "rejected"),
			AccountAuditEvents.PasswordResetCompleted => ("edit", "Password", "committed"),
			AccountAuditEvents.PasswordResetRejected when command.ReasonCode == AccountReasonCodes.StorageFailed => ("edit", "Password", "rolled_back"),
			AccountAuditEvents.PasswordResetRejected => ("edit", "Password", "rejected"),
			AccountAuditEvents.ContactUpdated => ("edit", "Email", "committed"),
			AccountAuditEvents.ContactRejected when command.ReasonCode == AccountReasonCodes.StorageFailed => ("edit", "Email", "rolled_back"),
			AccountAuditEvents.ContactRejected => ("edit", "Email", "rejected"),
			AccountAuditEvents.ProfileUpdated => ("edit", "DisplayName", "committed"),
			AccountAuditEvents.ProfileRejected when command.ReasonCode == AccountReasonCodes.StorageFailed => ("edit", "DisplayName", "rolled_back"),
			AccountAuditEvents.ProfileRejected => ("edit", "DisplayName", "rejected"),
			AccountAuditEvents.RegistrationCreated => ("add", "Account", "committed"),
			_ => (null, null, null)
		};

		if (action is null || outcome is null || fields is null)
		{
			return record;
		}

		var accountId = command.TargetAccountId ?? command.ActorAccountId;
		var failed = outcome is "rejected" or "rolled_back";
		return record with
		{
			Outcome = outcome,
			Level = failed ? LogLevel.Error : LogLevel.Information,
			TargetType = "account",
			TargetId = accountId,
			Action = action,
			Fields = fields
		};
	}

	private static string StageFor(string eventName)
	{
		if (eventName.StartsWith("account.login", StringComparison.Ordinal))
		{
			return "sign_in";
		}

		if (eventName.StartsWith("account.logout", StringComparison.Ordinal))
		{
			return "sign_out";
		}

		if (eventName.StartsWith("account.session", StringComparison.Ordinal))
		{
			return "session";
		}

		if (eventName.StartsWith("account.registration", StringComparison.Ordinal))
		{
			return "registration";
		}

		if (eventName.StartsWith("account.code", StringComparison.Ordinal))
		{
			return "verification";
		}

		if (eventName.StartsWith("account.username_recovery", StringComparison.Ordinal))
		{
			return "username_recovery";
		}

		if (eventName.StartsWith("account.password_reset", StringComparison.Ordinal))
		{
			return "password_reset";
		}

		return "account";
	}

	private static OperationalRecord Record(
		string? workflowId,
		string stage,
		string outcome,
		string eventCode,
		string summary,
		Guid? accountId,
		string? reason,
		bool instantaneous)
	{
		var failed = outcome is "failed" or "rejected" or "expired";
		return new OperationalRecord(
			stage,
			outcome,
			instantaneous ? OperationalRecord.InstantaneousElapsed : WorkflowTiming.ElapsedOrInstant(),
			RequestTraceAmbient.TraceId,
			null,
			accountId,
			null,
			null,
			null,
			eventCode,
			summary,
			null,
			reason is null ? null : "Reason=" + reason,
			failed ? LogLevel.Error : LogLevel.Information,
			workflowId);
	}

	private static void Write(OperationalRecord record)
	{
		try
		{
			OperationalLog.Write(record);
		}
		catch (Exception loggingFailure)
		{
			_ = loggingFailure;
		}
	}

	private static bool IsSafeToken(string? value)
	{
		if (string.IsNullOrEmpty(value))
		{
			return false;
		}

		foreach (var character in value)
		{
			if (character is not ((>= 'a' and <= 'z') or (>= '0' and <= '9') or '_'))
			{
				return false;
			}
		}

		return true;
	}
}
