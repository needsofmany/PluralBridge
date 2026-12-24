// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Tests;

/// <summary>
/// Anchor choice for a new fronting interval, and the write batch that stores it.
/// <see cref="FrontingAnchorContext.CompatibilitySystemId"/> executes production code and does not open a database connection.
/// The write-batch checks read source. They do not execute SQL Server.
/// </summary>
public sealed class FrontingAnchorContextTests
{
	private static readonly Guid MemberSystemId = Guid.Parse("11111111-1111-1111-1111-111111111111");
	private static readonly Guid SystemAnchorId = Guid.Parse("826D77CF-8B1A-A301-4EFE-1113E5A17E88");
	private static readonly Guid GroupAnchorId = Guid.Parse("22222222-2222-2222-2222-222222222222");
	private static readonly Guid PlaceAnchorId = Guid.Parse("33333333-3333-3333-3333-333333333333");

	/// <summary>A system anchor stores that system, including when the member is systemless or belongs to another system.</summary>
	[Fact]
	public void SystemAnchor_StoresTheSelectedSystem()
	{
		Assert.Equal(SystemAnchorId, FrontingAnchorContext.CompatibilitySystemId("system", SystemAnchorId, null));
		Assert.Equal(SystemAnchorId, FrontingAnchorContext.CompatibilitySystemId("system", SystemAnchorId, MemberSystemId));
	}

	/// <summary>A group or place anchor keeps the member's own system and does not replace it with the anchor id.</summary>
	[Fact]
	public void GroupAndPlaceAnchors_KeepTheMemberSystem()
	{
		Assert.Equal(MemberSystemId, FrontingAnchorContext.CompatibilitySystemId("group", GroupAnchorId, MemberSystemId));
		Assert.Equal(MemberSystemId, FrontingAnchorContext.CompatibilitySystemId("place", PlaceAnchorId, MemberSystemId));
		Assert.Null(FrontingAnchorContext.CompatibilitySystemId("group", GroupAnchorId, null));
		Assert.Null(FrontingAnchorContext.CompatibilitySystemId("place", PlaceAnchorId, null));
	}

	/// <summary>An unknown anchor type is rejected. The choice does not invent a system from placement.</summary>
	[Fact]
	public void UnknownAnchor_IsRejected()
	{
		Assert.Throws<ArgumentException>(() => FrontingAnchorContext.CompatibilitySystemId("member", GroupAnchorId, MemberSystemId));
		Assert.Throws<ArgumentException>(() => FrontingAnchorContext.CompatibilitySystemId("system", Guid.Empty, MemberSystemId));
	}

	/// <summary>
	/// The write batch stores the selected anchor and the same SystemId choice.
	/// Closing uses the member id and does not assign a new anchor. This reads source and does not execute the batch.
	/// </summary>
	[Fact]
	public void WriteBatch_StoresTheStartAnchorAndClosesByMember()
	{
		var source = File.ReadAllText(SavePath());
		var start = source.IndexOf("IF @Fronting = 1 AND @OpenCount = 0", StringComparison.Ordinal);
		var closeAt = source.IndexOf("IF @Fronting = 0 AND @OpenCount = 1", start, StringComparison.Ordinal);
		var auditAt = source.IndexOf("INSERT INTO dbo.pb_account_audit_events", closeAt, StringComparison.Ordinal);
		Assert.True(start >= 0 && closeAt > start && auditAt > closeAt);
		var batch = source[start..auditAt];
		var close = source[closeAt..auditAt];

		Assert.Contains("AccountId, AnchorObjectType,", batch, StringComparison.Ordinal);
		Assert.Contains("@AccountId, @AnchorObjectType,", batch, StringComparison.Ordinal);
		Assert.Contains("AnchorObjectType,", batch, StringComparison.Ordinal);
		Assert.Contains("CONVERT(nvarchar(36), @AnchorObjectId)", batch, StringComparison.Ordinal);
		Assert.Contains("WHERE MemberId = @MemberId AND AccountId = @AccountId", close, StringComparison.Ordinal);
		Assert.Contains("AND EndTimeMs IS NULL", close, StringComparison.Ordinal);
		Assert.Contains("AND IsLive = 1", close, StringComparison.Ordinal);
		Assert.DoesNotContain("AnchorObjectType", close, StringComparison.Ordinal);
		Assert.DoesNotContain("AnchorObjectId", close, StringComparison.Ordinal);
		Assert.DoesNotContain("SystemId", close, StringComparison.Ordinal);
	}

	private static string SavePath([System.Runtime.CompilerServices.CallerFilePath] string sourceFile = "")
	{
		return Path.GetFullPath(Path.Combine(
			Path.GetDirectoryName(sourceFile) ?? string.Empty,
			"..",
			"PluralBridge.Api",
			"PluralBridge.Api",
			"Controllers",
			"AnchorMemberProfileSave.cs"));
	}
}
