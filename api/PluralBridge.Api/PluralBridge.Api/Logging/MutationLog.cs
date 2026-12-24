// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Logging;
using PluralBridge.Api;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Logging;

/// <summary>
/// One persisted-change record. Field names are included. Entered values are not.
/// </summary>
/// <remarks>
/// <c>committed</c> is written only after the database operation has committed.
/// <c>rolled_back</c> is written only after rollback completes. <c>failed</c> is an established failure whose rollback was not confirmed.
/// <c>uncertain</c> means a connection or cancellation failure left the commit status unknown.
/// <c>unchanged</c> means the stored fronting state already matched the request, so no interval opened or closed.
/// <c>rejected</c> is a refusal before a write.
/// A browser preview is not a record. Local unsaved edits stay in the browser.
/// </remarks>
internal static class MutationLog
{
	internal static OperationalRecord MemberChange(
		string outcome,
		string action,
		Guid? actingAccountId,
		Guid? memberId,
		Guid? anchorId,
		string? anchorType,
		string fields,
		TimeSpan? elapsed)
	{
		var failed = outcome is "rejected" or "rolled_back" or "failed" or "uncertain";
		return new OperationalRecord(
			"mutation",
			outcome,
			OperationalRecord.FormatElapsed(elapsed),
			RequestTraceAmbient.TraceId,
			null,
			actingAccountId,
			null,
			null,
			null,
			"mutation." + action + "." + outcome,
			"Member " + action + " " + outcome,
			null,
			null,
			failed ? LogLevel.Error : LogLevel.Information,
			null,
			"member",
			memberId,
			anchorType,
			anchorId,
			action,
			fields);
	}

	internal static OperationalRecord Profile(
		string outcome,
		Guid? actingAccountId,
		Guid memberId,
		AnchorMemberProfileSave.PreparedSave? prepared,
		AnchorMemberProfileSave.PreparedPlacement? placement,
		bool avatarSaved,
		bool avatarRemoved,
		TimeSpan? elapsed)
	{
		return MemberChange(
			outcome,
			avatarRemoved ? "delete" : "edit",
			actingAccountId,
			memberId,
			prepared?.AnchorObjectId,
			prepared?.AnchorObjectType,
			ProfileFields(prepared, placement, avatarSaved, avatarRemoved),
			elapsed);
	}

	internal static OperationalRecord Fronting(
		string outcome,
		Guid? actingAccountId,
		Guid memberId,
		string anchorType,
		Guid anchorId,
		bool requestedFronting,
		bool intervalChanged,
		TimeSpan? elapsed)
	{
		var transition = outcome == "committed" && intervalChanged;
		var action = transition
			? requestedFronting ? "fronting_started" : "fronting_stopped"
			: "fronting";
		var summary = transition
			? requestedFronting ? "Fronting started" : "Fronting stopped"
			: "Fronting " + outcome;
		return MemberChange(
			outcome,
			action,
			actingAccountId,
			memberId,
			anchorId,
			anchorType,
			"Fronting",
			elapsed) with
		{
			Summary = summary,
			Detail = requestedFronting ? "Requested=fronting" : "Requested=not_fronting"
		};
	}

	/// <summary>
	/// Classifies an autocommit member write that threw. A thrown command is not a confirmed rollback.
	/// </summary>
	/// <param name="exception">The exception from the member command.</param>
	/// <returns><c>uncertain</c> when the commit status cannot be known. <c>failed</c> when the failure is established.</returns>
	internal static string ClassifyAutocommitFailure(Exception exception)
	{
		ArgumentNullException.ThrowIfNull(exception);
		return CommitStatusUncertain(exception) ? "uncertain" : "failed";
	}

	/// <summary>
	/// Classifies a failure inside an explicit transaction.
	/// </summary>
	/// <param name="exception">The exception that left the transaction open. It is not used as proof of rollback.</param>
	/// <param name="rollbackConfirmed">True only after <c>Rollback</c> returns.</param>
	/// <returns><c>rolled_back</c> when rollback completed. <c>uncertain</c> when it did not.</returns>
	internal static string ClassifyTransactionalFailure(Exception exception, bool rollbackConfirmed)
	{
		ArgumentNullException.ThrowIfNull(exception);
		return rollbackConfirmed ? "rolled_back" : "uncertain";
	}

	internal static OperationalRecord MemberAuditFailure(
		string action,
		Guid? actingAccountId,
		Guid? memberId,
		Guid? anchorId,
		string? anchorType,
		Exception failure,
		TimeSpan? elapsed)
	{
		ArgumentNullException.ThrowIfNull(failure);
		return new OperationalRecord(
			"audit",
			"failed",
			OperationalRecord.FormatElapsed(elapsed),
			RequestTraceAmbient.TraceId,
			null,
			actingAccountId,
			null,
			null,
			null,
			"member.write_audit.failed",
			"Member write audit failed",
			HostProcessDiagnostics.FormatSqlFacts(failure),
			"CommitStatus=committed",
			LogLevel.Error,
			null,
			"member",
			memberId,
			anchorType,
			anchorId,
			action,
			null);
	}

	private static bool CommitStatusUncertain(Exception exception)
	{
		switch (exception)
		{
			case SqlException sql:
				if (sql.Number < 0 || sql.Class >= 17)
				{
					return true;
				}

				for (var index = 1; index < sql.Errors.Count; index++)
				{
					SqlError error = sql.Errors[index];
					if (error.Number < 0 || error.Class >= 17)
					{
						return true;
					}
				}

				return exception.InnerException is not null && CommitStatusUncertain(exception.InnerException);
			case OperationCanceledException:
			case TimeoutException:
			case IOException:
			case InvalidOperationException:
				return true;
			case AggregateException aggregate:
				return aggregate.InnerExceptions.Count == 0
					|| aggregate.InnerExceptions.Any(CommitStatusUncertain);
			default:
				return exception.InnerException is not null && CommitStatusUncertain(exception.InnerException);
		}
	}

	internal static string ProfileFields(
		AnchorMemberProfileSave.PreparedSave? prepared,
		AnchorMemberProfileSave.PreparedPlacement? placement,
		bool avatarSaved,
		bool avatarRemoved)
	{
		var names = new List<string>();
		if (prepared?.SetDisplayName == true)
		{
			names.Add("DisplayName");
		}

		if (prepared?.SetPronouns == true)
		{
			names.Add("Pronouns");
		}

		if (prepared?.SetDescription == true)
		{
			names.Add("Description");
		}

		if (prepared?.SetColor == true)
		{
			names.Add("Color");
		}

		if (placement?.SetVisibility == true)
		{
			names.Add("Visibility");
		}

		if (placement?.SetPermission == true)
		{
			names.Add("Permission");
		}

		if (avatarSaved || avatarRemoved)
		{
			names.Add("Avatar");
		}

		return string.Join(',', names);
	}

	internal const string MemberTextFields =
		"DisplayName,Pronouns,Description,Color,IsPrivate,PreventTrusted,PreventsFrontNotifications,ReceiveMessageBoardNotifications,SupportsDescriptionMarkdown";

	internal static void Write(OperationalRecord record)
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
}
