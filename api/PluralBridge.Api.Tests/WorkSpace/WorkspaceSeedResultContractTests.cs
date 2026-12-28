// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using PluralBridge.Api.Account;
using PluralBridge.Api.Controllers;
using System.Security.Claims;
using PluralBridge.Api.Workspace;

namespace PluralBridge.Api.Tests;

/// <summary>
/// The seed procedure returns one result set, and every direct production caller captures it.
/// These tests read source files. They do not open a database connection or execute SQL.
/// </summary>
public sealed class WorkspaceSeedResultContractTests
{
	/// <summary>The current seed returns placement edges and account-scoped relationship labels. The historical deployment retains its original result-set contract.</summary>
	[Fact]
	public void SeedDeploymentAndCanonical_KeepTheirResultSetContracts()
	{
		var canonical = Normalize(Sql("pb_show_tree_step5_topology_seed_builder.sql"));
		var historical = Normalize(AlterBody(Sql("Members", "011_topology_seed_result_set.sql")));

		Assert.Contains("CREATE OR ALTER PROCEDURE dbo.pb_show_tree_step5_topology_seed_builder", canonical, StringComparison.Ordinal);
		Assert.Contains("CAST(N'edge' AS nvarchar(8)) AS RowKind", canonical, StringComparison.Ordinal);
		Assert.Contains("CAST(N'label' AS nvarchar(8))", canonical, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_account_object_placements p", canonical, StringComparison.Ordinal);
		Assert.Contains("WHERE p.AccountId = @AccountId", canonical, StringComparison.Ordinal);
		Assert.Contains("UNION ALL", canonical, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_relationship_labels_for_account(@AccountId)", canonical, StringComparison.Ordinal);
		Assert.Contains("WHERE ObjectType = N'system';", canonical, StringComparison.Ordinal);
		Assert.Contains("CAST(NULL AS uniqueidentifier) AS SystemId", canonical, StringComparison.Ordinal);
		Assert.Contains("CAST(NULL AS nvarchar(max)) AS EdgeLabel", canonical, StringComparison.Ordinal);
		Assert.DoesNotContain("#TopologyEdges", canonical, StringComparison.Ordinal);
		Assert.DoesNotContain("#SystemEdgeLabels", canonical, StringComparison.Ordinal);

		Assert.Contains("CREATE TABLE #BuiltTopologyEdges", historical, StringComparison.Ordinal);
		Assert.Contains("CREATE TABLE #BuiltSystemEdgeLabels", historical, StringComparison.Ordinal);
		Assert.Contains("SystemId uniqueidentifier NOT NULL PRIMARY KEY", historical, StringComparison.Ordinal);
		Assert.Contains("CAST(N'edge' AS nvarchar(8))", historical, StringComparison.Ordinal);
		Assert.Contains("CAST(N'label' AS nvarchar(8))", historical, StringComparison.Ordinal);
		Assert.Contains("CAST(NULL AS nvarchar(max))", historical, StringComparison.Ordinal);
		Assert.DoesNotContain("#TopologyEdges", historical, StringComparison.Ordinal);
		Assert.DoesNotContain("#SystemEdgeLabels", historical, StringComparison.Ordinal);
	}

	/// <summary>Recovery restores the procedure that writes the caller tables and returns no result set.</summary>
	[Fact]
	public void SeedRecovery_RestoresCallerTableWrites()
	{
		var recovery = Normalize(AlterBody(Sql("Members", "011_topology_seed_result_set_recovery.sql")));

		Assert.Contains("INSERT INTO #TopologyEdges", recovery, StringComparison.Ordinal);
		Assert.Contains("INSERT INTO #SystemEdgeLabels", recovery, StringComparison.Ordinal);
		Assert.DoesNotContain("#BuiltTopologyEdges", recovery, StringComparison.Ordinal);
		Assert.DoesNotContain("CAST(N'edge' AS nvarchar(8))", recovery, StringComparison.Ordinal);
	}

	/// <summary>The already deployed profile script stays a bare seed call. The new script captures the result.</summary>
	[Fact]
	public void ProfileDeployment_CapturesTheSeedResult()
	{
		var current = Normalize(AlterBody(Sql("Members", "010_profile_avatar_batch_graph_copy.sql")));
		var recovery = Normalize(AlterBody(Sql("Members", "012_profile_seed_result_capture_recovery.sql")));
		var next = Normalize(AlterBody(Sql("Members", "012_profile_seed_result_capture.sql")));

		Assert.Equal(current, recovery);
		Assert.Contains("EXEC dbo.pb_show_tree_step5_topology_seed_builder", current, StringComparison.Ordinal);
		Assert.DoesNotContain("@SeedRows", current, StringComparison.Ordinal);
		Assert.Equal(1, CountOf(next, "EXEC dbo.pb_show_tree_step5_topology_seed_builder"));
		Assert.True(next.IndexOf("INSERT INTO @SeedRows", StringComparison.Ordinal) < next.IndexOf("EXEC dbo.pb_show_tree_step5_topology_seed_builder", StringComparison.Ordinal));
		Assert.Contains("INSERT INTO #AvatarBatchGraphEdges", next, StringComparison.Ordinal);
		Assert.Contains("WHERE RowKind = N'edge'", next, StringComparison.Ordinal);
		Assert.Contains("WHERE RowKind = N'label'", next, StringComparison.Ordinal);
	}

	/// <summary>Every other direct SQL caller consumes the seed result before its own result sets.</summary>
	[Fact]
	public void DirectSqlCallers_CaptureTheSeedResult()
	{
		AssertCaptured(Sql("Left Panel Tree", "pb_show_tree_step4_members_by_email.sql"));
		AssertCaptured(Sql("Members", "get_members_for_anchor.sql"));
		AssertCaptured(Sql("Members", "009_inherit_example_visibility_permissions.sql"));
	}

	/// <summary>The opening seed and expansion use capture batches. Walker and the labeler stay on the procedure command.</summary>
	[Fact]
	public void OpeningSession_CapturesOnlyTheSeedProcedure()
	{
		var session = File.ReadAllText(WorkspaceFile("WorkspaceOpeningSession.cs"));
		var seed = session.IndexOf("command.Text == WorkspaceOpeningPlan.SeedProcedure", StringComparison.Ordinal);
		var expansion = session.IndexOf("command.Text == WorkspaceOpeningPlan.ExpansionProcedure", StringComparison.Ordinal);
		var seedCapture = session.IndexOf("ExecuteSeedCaptureAsync", StringComparison.Ordinal);
		var expansionCapture = session.IndexOf("ExecuteExpansionCaptureAsync", StringComparison.Ordinal);

		Assert.True(seed >= 0);
		Assert.True(expansion > seed);
		Assert.True(seedCapture > seed);
		Assert.True(expansionCapture > expansion);
		Assert.Contains("ExecuteProcedureAsync", session, StringComparison.Ordinal);
		Assert.Contains(WorkspaceOpeningPlan.SeedProcedure, AnchorMemberProfileSave.SeedResultCaptureSql, StringComparison.Ordinal);
		Assert.Equal(1, CountOf(AnchorMemberProfileSave.SeedResultCaptureSql, "EXEC " + WorkspaceOpeningPlan.SeedProcedure));
	}

	/// <summary>Both save batches and the single-avatar read use the same capture text.</summary>
	[Fact]
	public void SaveAndAvatar_UseTheSharedCaptureBatch()
	{
		var source = File.ReadAllText(ControllerFile("AnchorMemberProfileSave.cs"));
		var save = MethodBody(source, "internal static async Task<SavedProfile> ExecuteAsync(");
		var gate = MethodBody(source, "internal static async Task RequireMemberWriteAsync(");
		var fronting = MethodBody(source, "internal static async Task<FrontingApplyResult> ApplyFrontingAsync(");
		var avatar = MethodBody(source, "internal static async Task<(byte[] Bytes, string ContentType)?> ReadAvatarAsync(");

		Assert.Equal(1, CountOf(source, "internal const string SeedResultCaptureSql"));
		Assert.Contains("RequireMemberWriteAsync(", save, StringComparison.Ordinal);
		Assert.Contains("SeedRowsDeclarationSql + SeedResultCaptureSql", gate, StringComparison.Ordinal);
		Assert.Contains("RequireMemberWriteAsync(", fronting, StringComparison.Ordinal);
		Assert.Contains("SeedRowsDeclarationSql + SeedResultCaptureSql", avatar, StringComparison.Ordinal);
	}

	[Fact]
	public void Fronting_UsesCanonicalWriteGateAndAudit()
	{
		var source = File.ReadAllText(ControllerFile("AnchorMemberProfileSave.cs"));
		var fronting = MethodBody(source, "internal static async Task<FrontingApplyResult> ApplyFrontingAsync(");
		var gate = MethodBody(source, "internal static async Task RequireMemberWriteAsync(");

		var authorize = fronting.IndexOf("await RequireMemberWriteAsync(", StringComparison.Ordinal);
		var write = fronting.IndexOf("const string writeSql", StringComparison.Ordinal);
		Assert.True(authorize >= 0 && write > authorize);
		Assert.Contains("placement.AccountId = @AccountId", gate, StringComparison.Ordinal);
		Assert.Contains("AnchorWriteAuthorization.RequireCanonicalAsync(", gate, StringComparison.Ordinal);
		Assert.DoesNotContain("SystemId", fronting, StringComparison.Ordinal);
		Assert.DoesNotContain("SystemMembershipId", fronting, StringComparison.Ordinal);
		Assert.DoesNotContain("AnchorWriteAuthorization.RequireAsync(", fronting, StringComparison.Ordinal);
		var audit = fronting.IndexOf("INSERT INTO dbo.pb_account_audit_events", StringComparison.Ordinal);
		Assert.True(audit > write);
		Assert.Contains("@AccountId", fronting[audit..], StringComparison.Ordinal);
		Assert.Contains("@AnchorObjectType", fronting[audit..], StringComparison.Ordinal);
		Assert.Contains("CONVERT(nvarchar(36), @AnchorObjectId)", fronting[audit..], StringComparison.Ordinal);
	}

	[Fact]
	public void Fronting_StoresCanonicalAnchorAndClosesOnlyTheExistingLiveInterval()
	{
		var source = File.ReadAllText(ControllerFile("AnchorMemberProfileSave.cs"));
		var fronting = MethodBody(source, "internal static async Task<FrontingApplyResult> ApplyFrontingAsync(");
		var open = fronting.IndexOf("IF @Fronting = 1 AND @OpenCount = 0", StringComparison.Ordinal);
		var close = fronting.IndexOf("IF @Fronting = 0 AND @OpenCount = 1", StringComparison.Ordinal);
		var audit = fronting.IndexOf("INSERT INTO dbo.pb_account_audit_events", StringComparison.Ordinal);
		Assert.True(open >= 0 && close > open && audit > close);
		Assert.Contains("FROM dbo.pb_front_history WITH (UPDLOCK, HOLDLOCK)", fronting, StringComparison.Ordinal);
		Assert.Contains("IF @OpenCount > 1", fronting, StringComparison.Ordinal);
		Assert.Contains("INSERT INTO dbo.pb_front_history", fronting[open..close], StringComparison.Ordinal);
		Assert.Contains("@AnchorObjectType", fronting[open..close], StringComparison.Ordinal);
		Assert.Contains("CONVERT(nvarchar(36), @AnchorObjectId)", fronting[open..close], StringComparison.Ordinal);
		Assert.Contains("WHERE MemberId = @MemberId", fronting[close..audit], StringComparison.Ordinal);
		Assert.Contains("AND EndTimeMs IS NULL", fronting[close..audit], StringComparison.Ordinal);
		Assert.Contains("AND IsLive = 1", fronting[close..audit], StringComparison.Ordinal);
		Assert.Contains("IsLive = 0", fronting[close..audit], StringComparison.Ordinal);
		Assert.DoesNotContain("AnchorObjectId", fronting[close..audit], StringComparison.Ordinal);
		Assert.DoesNotContain("AnchorObjectType", fronting[close..audit], StringComparison.Ordinal);
	}

	[Fact]
	public void ExistingMemberAuditWrites_UseUnifiedAuditContract()
	{
		var source = File.ReadAllText(ControllerFile("AnchorMemberProfileSave.cs"));
		var writer = File.ReadAllText(ControllerFile("MemberWriteAuditWriter.cs"));
		var batch = "INSERT INTO dbo.pb_account_audit_events";
		Assert.Equal(2, CountOf(source, batch));
		Assert.Equal(1, CountOf(writer, batch));

		foreach (var sql in source.Split(batch, StringSplitOptions.None).Skip(1).Append(writer[writer.IndexOf(batch, StringComparison.Ordinal)..]))
		{
			Assert.Contains("ActorAccountId, TargetAccountId,", sql, StringComparison.Ordinal);
			Assert.Contains("EventName, Outcome, ReasonCode,", sql, StringComparison.Ordinal);
			Assert.Contains("CorrelationId, Source,", sql, StringComparison.Ordinal);
			Assert.Contains("ObjectType, ObjectId,", sql, StringComparison.Ordinal);
			Assert.Contains("AnchorObjectType, AnchorObjectId", sql, StringComparison.Ordinal);
			Assert.Contains("@AccountId, @AccountId,", sql, StringComparison.Ordinal);
			Assert.Contains("N'succeeded', N'none',", sql, StringComparison.Ordinal);
			Assert.Contains("COALESCE(NULLIF(@RequestTraceId, N''), CONVERT(nvarchar(36), NEWID())), N'api',", sql, StringComparison.Ordinal);
			Assert.Contains("N'member', CONVERT(nvarchar(36), @MemberId),", sql, StringComparison.Ordinal);
		}
		Assert.Equal(2, CountOf(source, "N'member.edit', N'succeeded', N'none',"));
		Assert.Contains("@Operation, N'succeeded', N'none',", writer, StringComparison.Ordinal);
		Assert.Contains("N'system', CONVERT(nvarchar(36), @SystemId)", writer, StringComparison.Ordinal);
	}

	[Fact]
	public void MemberEditAndFronting_PersistAuthenticatedSessionId()
	{
		var source = File.ReadAllText(ControllerFile("AnchorMemberProfileSave.cs"));
		var controller = File.ReadAllText(ControllerFile("MeController.cs"));
		var save = MethodBody(source, "internal static async Task<SavedProfile> ExecuteAsync(");
		var fronting = MethodBody(source, "internal static async Task<FrontingApplyResult> ApplyFrontingAsync(");
		foreach (var method in new[] { save, fronting })
		{
			Assert.Contains("Guid? sessionId = null", method, StringComparison.Ordinal);
			Assert.Contains("SessionId,", method, StringComparison.Ordinal);
			Assert.Contains("@SessionId,", method, StringComparison.Ordinal);
			Assert.Contains("command.Parameters.Add(\"@SessionId\", SqlDbType.UniqueIdentifier).Value = (object?)sessionId ?? DBNull.Value;", method, StringComparison.Ordinal);
		}
		foreach (var name in new[] { "ExecuteAsync", "ApplyFrontingAsync" })
		{
			var start = controller.IndexOf("AnchorMemberProfileSave." + name + "(", StringComparison.Ordinal);
			Assert.True(start >= 0);
			var end = controller.IndexOf(");", start, StringComparison.Ordinal);
			Assert.True(end > start);
			Assert.Contains("sessionId: AccountSessionClaims.ReadSessionId(User)", controller[start..end], StringComparison.Ordinal);
		}
		var sessionId = Guid.NewGuid();
		ClaimsPrincipal Principal(string value, string? authType = "test") =>
			new(new ClaimsIdentity(new[] { new Claim(AccountSessionClaims.SessionId, value) }, authType));
		Assert.Equal(sessionId, AccountSessionClaims.ReadSessionId(Principal(sessionId.ToString("D"))));
		Assert.Null(AccountSessionClaims.ReadSessionId(Principal(Guid.Empty.ToString("D"))));
		Assert.Null(AccountSessionClaims.ReadSessionId(Principal("invalid")));
		Assert.Null(AccountSessionClaims.ReadSessionId(Principal(sessionId.ToString("D"), null)));
		Assert.Null(AccountSessionClaims.ReadSessionId(new ClaimsPrincipal(new ClaimsIdentity())));
	}

	private static void AssertCaptured(string sql)
	{
		var text = Normalize(sql);
		var capture = text.IndexOf("INSERT INTO @SeedRows", StringComparison.Ordinal);
		var call = text.IndexOf("EXEC dbo.pb_show_tree_step5_topology_seed_builder", StringComparison.Ordinal);
		Assert.True(capture >= 0);
		Assert.True(call > capture);
		Assert.Contains("WHERE RowKind = N'edge'", text, StringComparison.Ordinal);
		Assert.Contains("WHERE RowKind = N'label'", text, StringComparison.Ordinal);
	}

	private static string AlterBody(string text)
	{
		var normalized = Normalize(text);
		var marker = "\nALTER PROCEDURE [";
		var start = normalized.IndexOf(marker, StringComparison.Ordinal);
		Assert.True(start >= 0);
		var body = normalized[(start + 1)..];
		var stop = body.IndexOf("\nSET NOEXEC OFF", StringComparison.Ordinal);
		return stop >= 0 ? body[..stop] : body;
	}

	private static string Normalize(string text)
	{
		return text.Replace("\r\n", "\n", StringComparison.Ordinal).Replace('\r', '\n');
	}

	private static int CountOf(string text, string value)
	{
		var count = 0;
		var index = 0;
		while ((index = text.IndexOf(value, index, StringComparison.Ordinal)) >= 0)
		{
			count++;
			index += value.Length;
		}

		return count;
	}

	private static string MethodBody(string source, string signature)
	{
		var start = source.IndexOf(signature, StringComparison.Ordinal);
		Assert.True(start >= 0);
		var next = source.IndexOf("\n\tinternal static", start + signature.Length, StringComparison.Ordinal);
		if (next < 0)
		{
			next = source.IndexOf("\n\tprivate static", start + signature.Length, StringComparison.Ordinal);
		}

		Assert.True(next > start);
		return source[start..next];
	}

	private static string Sql(params string[] parts)
	{
		return File.ReadAllText(Path.GetFullPath(Path.Combine(new[] { RepositoryRoot(), "scripts", "sqlserver" }.Concat(parts).ToArray())));
	}

	private static string ControllerFile(string fileName)
	{
		return Path.GetFullPath(Path.Combine(RepositoryRoot(), "api", "PluralBridge.Api", "PluralBridge.Api", "Controllers", fileName));
	}

	private static string WorkspaceFile(string fileName)
	{
		return Path.GetFullPath(Path.Combine(RepositoryRoot(), "api", "PluralBridge.Api", "PluralBridge.Api", "Workspace", fileName));
	}

	private static string RepositoryRoot([System.Runtime.CompilerServices.CallerFilePath] string sourceFile = "")
	{
		return Path.GetFullPath(Path.Combine(Path.GetDirectoryName(sourceFile) ?? string.Empty, "..", "..", ".."));
	}
}
