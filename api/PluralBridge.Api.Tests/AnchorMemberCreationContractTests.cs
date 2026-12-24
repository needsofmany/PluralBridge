// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

namespace PluralBridge.Api.Tests;

/// <summary>
/// The anchor creation route calls the installed procedure and then the existing branch gate.
/// These tests read source files. They do not open a database connection or execute SQL.
/// </summary>
public sealed class AnchorMemberCreationContractTests
{
	/// <summary>The installed procedure leaves the transaction and the branch decision to the caller.</summary>
	[Fact]
	public void Procedure_RequiresCallerTransactionAndReturnsOutputId()
	{
		var sql = File.ReadAllText(SqlPath());

		Assert.Contains("@MemberId uniqueidentifier = NULL OUTPUT", sql, StringComparison.Ordinal);
		Assert.Contains("IF @@TRANCOUNT = 0 OR XACT_STATE() <> 1", sql, StringComparison.Ordinal);
		Assert.Contains("SET @MemberId = @CreatedMemberId;", sql, StringComparison.Ordinal);
		Assert.DoesNotContain("COMMIT TRANSACTION", sql, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("ROLLBACK", sql, StringComparison.OrdinalIgnoreCase);
		Assert.DoesNotContain("@Branch", sql, StringComparison.Ordinal);
		Assert.DoesNotContain("IsAuthorizedForMemberWrite", sql, StringComparison.Ordinal);
	}

	/// <summary>Creation stores once, authorizes the provisional member, and commits only after that gate.</summary>
	[Fact]
	public void CreateAnchorMember_UsesOneTransactionAndTheExistingBranchGate()
	{
		var source = File.ReadAllText(ControllerPath());
		var method = MethodBody(source, "public async Task<IActionResult> CreateAnchorMember(");

		var graph = method.IndexOf("CreateGraphTablesAsync", StringComparison.Ordinal);
		var begin = method.IndexOf("BeginTransactionAsync", StringComparison.Ordinal);
		var create = method.IndexOf("CreateMemberAtDestinationAsync", StringComparison.Ordinal);
		var authorize = method.IndexOf("RequireMemberWriteAsync", StringComparison.Ordinal);
		var commit = method.IndexOf("CommitAsync", StringComparison.Ordinal);

		Assert.True(graph >= 0 && graph < begin);
		Assert.True(begin < create);
		Assert.True(create < authorize);
		Assert.True(authorize < commit);
		Assert.Contains("StatusCodes.Status201Created", method, StringComparison.Ordinal);
		Assert.Contains("sessionId: AccountSessionClaims.ReadSessionId(User)", method, StringComparison.Ordinal);
		Assert.Contains("anchorObjectType = prepared.AnchorObjectType", method, StringComparison.Ordinal);
		Assert.Contains("anchorObjectId = prepared.AnchorObjectId", method, StringComparison.Ordinal);
		Assert.DoesNotContain("ExecuteAsync", method, StringComparison.Ordinal);
		Assert.DoesNotContain("ApplyPlacementAsync", method, StringComparison.Ordinal);
		Assert.DoesNotContain("ApplyAvatarAsync", method, StringComparison.Ordinal);
		Assert.DoesNotContain("IsAuthorizedForMemberWrite", method, StringComparison.Ordinal);
		Assert.DoesNotContain("CurrentSystem", method, StringComparison.Ordinal);
		Assert.Contains("RollbackAsync", method, StringComparison.Ordinal);
	}

	/// <summary>The procedure call passes the selected anchor and the prepared avatar dimensions.</summary>
	[Fact]
	public void CreateMemberAtDestination_PassesSelectedAnchorAndPreparedAvatar()
	{
		var source = File.ReadAllText(ControllerPath());
		var method = MethodBody(source, "private static async Task<Guid> CreateMemberAtDestinationAsync(");

		Assert.Contains("dbo.pb_create_member_with_destination", method, StringComparison.Ordinal);
		Assert.Contains("CommandType.StoredProcedure", method, StringComparison.Ordinal);
		Assert.Contains("prepared.AnchorObjectType", method, StringComparison.Ordinal);
		Assert.Contains("prepared.AnchorObjectId", method, StringComparison.Ordinal);
		Assert.Contains("ParameterDirection.Output", method, StringComparison.Ordinal);
		Assert.Contains("Guid? sessionId", method, StringComparison.Ordinal);
		Assert.Contains("command.Parameters.Add(\"@SessionId\", SqlDbType.UniqueIdentifier).Value = (object?)sessionId ?? DBNull.Value;", method, StringComparison.Ordinal);
		Assert.Contains("avatar?.Width", method, StringComparison.Ordinal);
		Assert.Contains("avatar?.Height", method, StringComparison.Ordinal);
		Assert.Contains("avatar?.Bytes", method, StringComparison.Ordinal);
		Assert.DoesNotContain("Commit", method, StringComparison.Ordinal);
		Assert.DoesNotContain("Rollback", method, StringComparison.Ordinal);
	}

	private static string MethodBody(string source, string signature)
	{
		var start = source.IndexOf(signature, StringComparison.Ordinal);
		Assert.True(start >= 0);
		var next = source.IndexOf("\n\t/// <summary>", start + signature.Length, StringComparison.Ordinal);
		Assert.True(next > start);
		return source[start..next];
	}

	private static string ControllerPath([System.Runtime.CompilerServices.CallerFilePath] string sourceFile = "")
	{
		return Path.GetFullPath(Path.Combine(
			Path.GetDirectoryName(sourceFile) ?? string.Empty,
			"..",
			"PluralBridge.Api",
			"PluralBridge.Api",
			"Controllers",
			"MeController.cs"));
	}

	private static string SqlPath([System.Runtime.CompilerServices.CallerFilePath] string sourceFile = "")
	{
		return Path.GetFullPath(Path.Combine(
			Path.GetDirectoryName(sourceFile) ?? string.Empty,
			"..",
			"..",
			"scripts",
			"sqlserver",
			"Members",
			"018_create_member_with_destination.sql"));
	}
}
