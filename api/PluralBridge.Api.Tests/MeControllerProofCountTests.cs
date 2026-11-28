// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

namespace PluralBridge.Api.Tests;

/// <summary>
/// Session counts use the signed-in account and distinct ids.
/// This reads the production source. It does not open a connection or execute SQL.
/// </summary>
public sealed class MeControllerProofCountTests
{
	/// <summary>
	/// Counts stay on the signed-in account. Mappings are the rows in the discovered import batches.
	/// The previous mapping count kept only rows whose PluralBridgeId was an authorized system id.
	/// </summary>
	[Fact]
	public void Counts_UseTheSignedInAccountAndDistinctIds()
	{
		var source = File.ReadAllText(ControllerPath());
		var method = MethodBody(source, "private static async Task<Dictionary<string, long>> ReadCountsAsync(");

		Assert.Contains("om.AccountId = @AccountId", method, StringComparison.Ordinal);
		Assert.Contains("s.StatusName = N'Active'", method, StringComparison.Ordinal);
		Assert.Contains("COUNT_BIG(DISTINCT anchorId.ObjectId)", method, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_group_members AS gm", method, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_place_members AS pm", method, StringComparison.Ordinal);
		Assert.Contains("UNION", method, StringComparison.Ordinal);
		Assert.Contains("COUNT_BIG(DISTINCT fh.FrontHistoryId)", method, StringComparison.Ordinal);
		Assert.Contains("fh.SystemId IS NULL", method, StringComparison.Ordinal);
		Assert.DoesNotContain("AnchorObjectType", method, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_custom_fields WHERE AccountId = @AccountId", method, StringComparison.Ordinal);
		Assert.DoesNotContain("pb_custom_fields WHERE SystemId", method, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_privacy_buckets WHERE SystemId IN", method, StringComparison.Ordinal);
		Assert.Contains("TRY_CONVERT(uniqueidentifier, sim.PluralBridgeId) IN", method, StringComparison.Ordinal);
		Assert.Contains("COUNT_BIG(DISTINCT sim.SourceIdMapId)", method, StringComparison.Ordinal);
		Assert.Contains("sim.ImportBatchId IN", method, StringComparison.Ordinal);
		Assert.Contains("COUNT_BIG(DISTINCT sr.SourceRecordId)", method, StringComparison.Ordinal);
		Assert.Contains("ss.SourceSystemCode IN", method, StringComparison.Ordinal);
		Assert.DoesNotContain("FROM dbo.pb_source_id_map AS sim WHERE {sourceIdMapFilter}", method, StringComparison.Ordinal);
	}

	/// <summary>
	/// The session screen reads live account, switch, and selection values and keeps the raw payload.
	/// </summary>
	[Fact]
	public void SessionScreen_UsesLiveValuesAndKeepsRawJson()
	{
		var session = File.ReadAllText(AppSource("js", "legacy-app.js"));
		var navigator = File.ReadAllText(AppSource("js", "navigator.js"));
		var styles = File.ReadAllText(AppSource("css", "legacy-app.css"));

		Assert.Contains("payload.currentAccount", session, StringComparison.Ordinal);
		Assert.Contains("sessionWorkspaceLabel", session, StringComparison.Ordinal);
		Assert.Contains("databaseWritesDisabled === false", session, StringComparison.Ordinal);
		Assert.Contains("function createAppPage(titleText)", session, StringComparison.Ordinal);
		Assert.Contains("createThemeToolbarButton", session, StringComparison.Ordinal);
		Assert.Contains("className = \"app-page member-list\"", session, StringComparison.Ordinal);
		Assert.Contains("className = \"member-toolbar app-page-toolbar\"", session, StringComparison.Ordinal);
		Assert.Contains("className = \"developer-tools-panel session-anchor-details\"", session, StringComparison.Ordinal);
		Assert.Contains("getSelectedAnchor", session, StringComparison.Ordinal);
		Assert.Contains("No anchor is selected.", session, StringComparison.Ordinal);
		Assert.DoesNotContain("createSessionCountCard(\"Privacy", session, StringComparison.Ordinal);
		Assert.Contains("textContent = \"Raw JSON\"", session, StringComparison.Ordinal);
		Assert.Contains("JSON.stringify(payload, null, 2)", session, StringComparison.Ordinal);
		Assert.DoesNotContain("read-only proof", session, StringComparison.Ordinal);
		Assert.Contains("selectedAnchor = {", navigator, StringComparison.Ordinal);
		Assert.Contains("The last selected anchor is kept", navigator, StringComparison.Ordinal);
		Assert.Contains("function setAnchorCountsOpen(open)", session, StringComparison.Ordinal);
		Assert.Contains("card.classList.toggle(\"is-open\", open)", session, StringComparison.Ordinal);
		Assert.Contains("button.setAttribute(\"aria-expanded\", open ? \"true\" : \"false\")", session, StringComparison.Ordinal);
		Assert.Contains(".session-anchor-lines[hidden]", styles, StringComparison.Ordinal);
		Assert.Contains(".session-anchor-count:not(.is-open) .session-anchor-lines", styles, StringComparison.Ordinal);
		Assert.Contains("color: var(--pb-text-strong);", styles, StringComparison.Ordinal);
		Assert.Contains("background: var(--pb-accent-16);", styles, StringComparison.Ordinal);
		var members = File.ReadAllText(AppSource("js", "members.js"));
		var pageStyles = File.ReadAllText(AppSource("css", "members.css"));
		Assert.Contains("function createThemeToolbarButton()", members, StringComparison.Ordinal);
		Assert.Contains("viewGroup.appendChild(createThemeToolbarButton())", members, StringComparison.Ordinal);
		Assert.Contains(".application-main:has(.app-page)", pageStyles, StringComparison.Ordinal);
		Assert.Contains(".app-page-body", pageStyles, StringComparison.Ordinal);
		Assert.Contains("var(--pb-members-frame-gradient)", pageStyles, StringComparison.Ordinal);
	}

	private static string MethodBody(string source, string signature)
	{
		var start = source.IndexOf(signature, StringComparison.Ordinal);
		Assert.True(start >= 0);
		var next = source.IndexOf("\n\tprivate static async Task<ProofSystem?>", start + signature.Length, StringComparison.Ordinal);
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

	private static string AppSource(string folder, string fileName, [System.Runtime.CompilerServices.CallerFilePath] string sourceFile = "")
	{
		return Path.GetFullPath(Path.Combine(
			Path.GetDirectoryName(sourceFile) ?? string.Empty,
			"..",
			"..",
			"app",
			"src",
			folder,
			fileName));
	}
}
