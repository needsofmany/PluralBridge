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
		Assert.Contains("INNER JOIN dbo.pb_account_object_placements AS p", method, StringComparison.Ordinal);
		Assert.Contains("p.AccountId = @AccountId", method, StringComparison.Ordinal);
		Assert.DoesNotContain("m.SystemId", method, StringComparison.Ordinal);
		Assert.DoesNotContain("pb_group_members", method, StringComparison.Ordinal);
		Assert.Contains("INNER JOIN dbo.pb_account_object_placements AS gp", method, StringComparison.Ordinal);
		Assert.Contains("gp.AccountId = @AccountId", method, StringComparison.Ordinal);
		Assert.Contains("gp.ParentObjectType = N'group'", method, StringComparison.Ordinal);
		Assert.Contains("gp.ChildObjectType = N'member'", method, StringComparison.Ordinal);
		Assert.Contains("TRY_CONVERT(uniqueidentifier, gp.ChildObjectId) = m.MemberId", method, StringComparison.Ordinal);
		Assert.Contains("TRY_CONVERT(uniqueidentifier, gp.ParentObjectId) IN ({groups})", method, StringComparison.Ordinal);
		Assert.DoesNotContain("pb_place_members", method, StringComparison.Ordinal);
		Assert.Contains("INNER JOIN dbo.pb_account_object_placements AS pp", method, StringComparison.Ordinal);
		Assert.Contains("pp.AccountId = @AccountId", method, StringComparison.Ordinal);
		Assert.Contains("pp.ParentObjectType = N'place'", method, StringComparison.Ordinal);
		Assert.Contains("pp.ChildObjectType = N'member'", method, StringComparison.Ordinal);
		Assert.Contains("TRY_CONVERT(uniqueidentifier, pp.ChildObjectId) = m.MemberId", method, StringComparison.Ordinal);
		Assert.Contains("TRY_CONVERT(uniqueidentifier, pp.ParentObjectId) IN ({places})", method, StringComparison.Ordinal);
		Assert.Contains("UNION", method, StringComparison.Ordinal);
		Assert.Contains("COUNT_BIG(DISTINCT fh.FrontHistoryId)", method, StringComparison.Ordinal);
		Assert.Contains("fh.AccountId = @AccountId", method, StringComparison.Ordinal);
		Assert.DoesNotContain("AnchorObjectType", method, StringComparison.Ordinal);
		Assert.Contains("SELECT CAST(COUNT_BIG(DISTINCT CustomFieldId) AS bigint) FROM dbo.pb_custom_fields WHERE AccountId = @AccountId AND CustomFieldTypeCode = 5;", method, StringComparison.Ordinal);
		Assert.DoesNotContain("pb_custom_fields WHERE SystemId", method, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_privacy_buckets WHERE SystemId IN", method, StringComparison.Ordinal);
		Assert.Contains("TRY_CONVERT(uniqueidentifier, sim.PluralBridgeId) IN", method, StringComparison.Ordinal);
		Assert.Contains("COUNT_BIG(DISTINCT sim.SourceIdMapId)", method, StringComparison.Ordinal);
		Assert.Contains("sim.ImportBatchId IN", method, StringComparison.Ordinal);
		Assert.Contains("COUNT_BIG(DISTINCT sr.SourceRecordId)", method, StringComparison.Ordinal);
		Assert.Contains("ss.SourceSystemCode IN", method, StringComparison.Ordinal);
		Assert.DoesNotContain("FROM dbo.pb_source_id_map AS sim WHERE {sourceIdMapFilter}", method, StringComparison.Ordinal);
	}

	[Fact]
	public void RelationshipRead_LocksCanonicalMemberPlacements()
	{
		var path = Path.Combine(Path.GetDirectoryName(ControllerPath())!, "AnchorMemberRelationshipAccess.cs");
		var source = File.ReadAllText(path);
		Assert.DoesNotContain("pb_group_members", source, StringComparison.Ordinal);
		Assert.Contains("AccountId=@AccountId AND ParentObjectType=N'group' AND ChildObjectType=N'member'", source, StringComparison.Ordinal);
		Assert.DoesNotContain("pb_place_members", source, StringComparison.Ordinal);
		Assert.Contains("FROM dbo.pb_account_object_placements WITH (UPDLOCK,HOLDLOCK)", source, StringComparison.Ordinal);
		Assert.Contains("AccountId=@AccountId AND ParentObjectType=N'place' AND ChildObjectType=N'member'", source, StringComparison.Ordinal);
		Assert.Contains("TRY_CONVERT(uniqueidentifier,ChildObjectId)=@MemberId", source, StringComparison.Ordinal);
	}

	[Fact]
	public void SystemsRead_GetsGroupMembersFromCanonicalPlacements()
	{
		var path = Path.Combine(Path.GetDirectoryName(ControllerPath())!, "SystemsController.cs");
		var source = File.ReadAllText(path);
		Assert.DoesNotContain("pb_group_members", source, StringComparison.Ordinal);
		Assert.Contains("SELECT DISTINCT g.GroupId, m.MemberId", source, StringComparison.Ordinal);
		Assert.Contains("WHERE p.AccountId = @AccountId", source, StringComparison.Ordinal);
		Assert.Contains("p.ParentObjectType = N'group'", source, StringComparison.Ordinal);
		Assert.Contains("p.ChildObjectType = N'member'", source, StringComparison.Ordinal);
	}

	/// <summary>
	/// The session screen reads live account, switch, and selection values and keeps the raw payload.
	/// </summary>
	[Fact]
	public void SessionScreen_UsesLiveValuesAndKeepsRawJson()
	{
		var frame = File.ReadAllText(AppSource("js", "legacy-app.js"));
		var session = File.ReadAllText(AppSource("js", "session-screen.js"));
		var navigator = File.ReadAllText(AppSource("js", "navigator.js"));
		var styles = File.ReadAllText(AppSource("css", "session-screen.css"));

		Assert.Contains("payload.currentAccount", session, StringComparison.Ordinal);
		Assert.Contains("sessionWorkspaceLabel", session, StringComparison.Ordinal);
		Assert.Contains("databaseWritesDisabled === false", session, StringComparison.Ordinal);
		Assert.Contains("function createAppPage(titleText)", frame, StringComparison.Ordinal);
		Assert.Contains("createThemeToolbarButton", frame, StringComparison.Ordinal);
		Assert.Contains("className = \"app-page member-list\"", frame, StringComparison.Ordinal);
		Assert.Contains("className = \"member-toolbar app-page-toolbar\"", frame, StringComparison.Ordinal);
		var shared = File.ReadAllText(AppSource("js", "settings-demo-dialog.js"));
		var sharedStyles = File.ReadAllText(AppSource("css", "settings-demo-dialog.css"));
		Assert.Contains("makeGroup(\"Current anchor\", details)", session, StringComparison.Ordinal);
		Assert.Contains("getSelectedAnchor", session, StringComparison.Ordinal);
		Assert.Contains("No anchor is selected.", session, StringComparison.Ordinal);
		Assert.Contains("title: \"Record counts\"", session, StringComparison.Ordinal);
		Assert.Contains("title: \"Settings\"", session, StringComparison.Ordinal);
		Assert.Contains("[\"Custom Fields\", count(\"customFields\")]", session, StringComparison.Ordinal);
		Assert.Contains("[\"Source ID mappings\", count(\"sourceIdMappings\")]", session, StringComparison.Ordinal);
		Assert.Contains("[\"Groups\", count(\"groups\")]", session, StringComparison.Ordinal);
		Assert.Contains("[\"Systems\", count(\"systems\")]", session, StringComparison.Ordinal);
		Assert.Contains("[\"Places\", count(\"places\")]", session, StringComparison.Ordinal);
		Assert.Contains("sessionCount(counts, \"systems\") + sessionCount(counts, \"groups\") + sessionCount(counts, \"places\")", session, StringComparison.Ordinal);
		Assert.Contains("screen.body.classList.add(\"session-form\")", session, StringComparison.Ordinal);
		Assert.Contains("presentation.pages.forEach", session, StringComparison.Ordinal);
		Assert.Contains("screen.body.appendChild(section)", session, StringComparison.Ordinal);
		Assert.Contains("makeDisclosure(\"Raw JSON\", \"\", makeJson(payload), false)", session, StringComparison.Ordinal);
		Assert.Contains("makeRows([[\"Object ID\", anchor.objectId]]), false)", session, StringComparison.Ordinal);
		Assert.Contains(".session-screen .session-page-title", styles, StringComparison.Ordinal);
		Assert.Contains(".session-screen .session-form .settings-demo-page { width: 100%; }", styles, StringComparison.Ordinal);
		Assert.Contains(":is(.settings-demo-dialog, .session-form) .settings-demo-page", sharedStyles, StringComparison.Ordinal);
		Assert.Contains("max-width: 760px", sharedStyles, StringComparison.Ordinal);
		Assert.Contains("grid-template-columns: minmax(0, 1fr) minmax(0, 1fr)", sharedStyles, StringComparison.Ordinal);
		Assert.Contains("overflow-wrap: anywhere", sharedStyles, StringComparison.Ordinal);
		Assert.Contains(".settings-demo-disclosure[open] > .settings-demo-disclosure-summary > .settings-demo-disclosure-chevron", sharedStyles, StringComparison.Ordinal);
		Assert.Contains("color: var(--pb-text-strong);", sharedStyles, StringComparison.Ordinal);
		Assert.Contains("background: var(--pb-input-bg);", sharedStyles, StringComparison.Ordinal);
		Assert.Contains("JSON.stringify(value, null, 2)", shared, StringComparison.Ordinal);
		Assert.Contains("createElement(\"details\", \"settings-demo-disclosure\")", shared, StringComparison.Ordinal);
		Assert.Contains("details.open = initiallyOpen === true", shared, StringComparison.Ordinal);
		Assert.Contains("createElement(\"summary\", \"settings-demo-disclosure-summary\")", shared, StringComparison.Ordinal);
		Assert.Contains("details.append(summary, panel)", shared, StringComparison.Ordinal);
		Assert.Contains("selectedAnchor = {", navigator, StringComparison.Ordinal);
		Assert.Contains("The last selected anchor is kept", navigator, StringComparison.Ordinal);
		Assert.DoesNotContain("count(\"privacy", session, StringComparison.Ordinal);
		Assert.DoesNotContain("read-only proof", session, StringComparison.Ordinal);
		var members = File.ReadAllText(AppSource("js", "members.js"));
		var toolbar = File.ReadAllText(AppSource("js", "member-toolbar.js"));
		var pageStyles = File.ReadAllText(AppSource("css", "members.css"));
		Assert.Contains("function createThemeToolbarButton()", toolbar, StringComparison.Ordinal);
		Assert.Contains("viewGroup.appendChild(createThemeToolbarButton())", toolbar, StringComparison.Ordinal);
		Assert.Contains("return window.PluralBridge.memberToolbar.createThemeToolbarButton();", members, StringComparison.Ordinal);
		Assert.Contains(".application-main:has(.app-page)", pageStyles, StringComparison.Ordinal);
		Assert.Contains(".app-page-body", pageStyles, StringComparison.Ordinal);
		Assert.Contains("var(--pb-members-frame-gradient)", pageStyles, StringComparison.Ordinal);
	}

	/// <summary>
	/// Opening Session releases the Members navigator, and returning to Members mounts again.
	/// A second click while Members is already visible does not mount. This reads the production source and does not execute the browser.
	/// </summary>
	[Fact]
	public void SessionNavigation_ReleasesMembersAndTheReturnMountsAgain()
	{
		var session = File.ReadAllText(AppSource("js", "legacy-app.js"));
		var screen = File.ReadAllText(AppSource("js", "session-screen.js"));
		var pageStyles = File.ReadAllText(AppSource("css", "members.css"));
		var renderMe = ScriptBody(screen, "function render(payload)");
		var showMembers = ScriptBody(session, "function showMembersWorkspace()");
		var renderContract = ScriptBody(session, "async function renderContract(key)");
		var beforeFetch = renderContract[..renderContract.IndexOf("const endpoint = await endpointBuilder()", StringComparison.Ordinal)];

		Assert.DoesNotContain("parkMountedMembersView", session, StringComparison.Ordinal);
		Assert.DoesNotContain("restoreParkedMembersView", session, StringComparison.Ordinal);
		Assert.DoesNotContain("retained-members-view", session, StringComparison.Ordinal);
		Assert.DoesNotContain("retained-members-view", pageStyles, StringComparison.Ordinal);
		Assert.DoesNotContain("members-view-retained", pageStyles, StringComparison.Ordinal);
		Assert.DoesNotContain("parkMountedMembersView()", renderMe, StringComparison.Ordinal);
		Assert.Contains("clearOutput()", renderMe, StringComparison.Ordinal);

		var alreadyVisible = showMembers.IndexOf("if (mountedMembersView())", StringComparison.Ordinal);
		var releaseCall = showMembers.IndexOf("releaseCurrentMembersView()", StringComparison.Ordinal);
		var mountCall = showMembers.IndexOf("navigatorView.mount(", StringComparison.Ordinal);
		Assert.True(alreadyVisible >= 0);
		Assert.True(releaseCall > alreadyVisible);
		Assert.True(mountCall > releaseCall);
		Assert.Contains("clearPluralMapDisplay()", ScriptBody(session, "function releaseCurrentMembersView()"), StringComparison.Ordinal);

		Assert.Contains("if (key === \"members\")", beforeFetch, StringComparison.Ordinal);
		Assert.Contains("showMembersWorkspace()", beforeFetch, StringComparison.Ordinal);
		Assert.Contains("releaseCurrentMembersView()", beforeFetch, StringComparison.Ordinal);
		Assert.DoesNotContain("if (key !== \"me\")", beforeFetch, StringComparison.Ordinal);

		var successGuard = renderContract.IndexOf("if (generation !== contractRenderGeneration)", StringComparison.Ordinal);
		var renderMeCall = renderContract.IndexOf("renderMe(payload)", StringComparison.Ordinal);
		Assert.True(successGuard >= 0 && successGuard < renderMeCall);
		var catchStart = renderContract.LastIndexOf("} catch (error)", StringComparison.Ordinal);
		var catchBody = renderContract[catchStart..];
		var catchGuard = catchBody.IndexOf("generation !== contractRenderGeneration", StringComparison.Ordinal);
		Assert.True(catchGuard >= 0);
		Assert.True(catchGuard < catchBody.IndexOf("renderPayload(", StringComparison.Ordinal));
	}

	/// <summary>
	/// Sign-out drops retained Members state before the logout request, and no Members toolbar control reloads the workspace.
	/// This reads the production source. It does not execute the browser, so it cannot observe network calls or object-URL revocation.
	/// </summary>
	[Fact]
	public void SignOut_DropsRetainedMembersBeforeTheLogoutRequest()
	{
		var session = File.ReadAllText(AppSource("js", "legacy-app.js"));
		var navigator = File.ReadAllText(AppSource("js", "navigator.js"));
		var members = File.ReadAllText(AppSource("js", "members.js"));
		var logout = ScriptBody(session, "async function logout()");
		var refresh = ScriptBody(navigator, "function refresh(preferredPathKey)");
		var clear = ScriptBody(navigator, "function clear()");
		var forget = ScriptBody(navigator, "function forgetSignedInNavigation()");
		var releaseMemory = ScriptBody(members, "function releaseHeldAccountMemory()");
		var toolbar = ScriptBody(File.ReadAllText(AppSource("js", "member-toolbar.js")), "function createMemberToolbar(options)");
		var showMembers = ScriptBody(session, "function showMembersWorkspace()");

		var generation = logout.IndexOf("contractRenderGeneration += 1", StringComparison.Ordinal);
		var revoke = logout.IndexOf("revokeSurfaceBlobUrls(output)", StringComparison.Ordinal);
		var clearDisplay = logout.IndexOf("clearPluralMapDisplay()", StringComparison.Ordinal);
		var forgetCall = logout.IndexOf("forgetSignedInNavigation()", StringComparison.Ordinal);
		var discard = logout.IndexOf("discardMembersSurfaces()", StringComparison.Ordinal);
		var logoutPost = logout.IndexOf("fetch(\"/logout\"", StringComparison.Ordinal);
		Assert.True(generation >= 0);
		Assert.True(revoke > generation);
		Assert.True(clearDisplay > revoke);
		Assert.True(forgetCall > clearDisplay);
		Assert.True(discard > forgetCall);
		Assert.True(logoutPost > discard);
		Assert.Contains("releaseHeldAccountMemory()", logout, StringComparison.Ordinal);
		Assert.Contains("window.location.href = \"/login\"", logout, StringComparison.Ordinal);
		Assert.DoesNotContain("showMembersWorkspace()", logout, StringComparison.Ordinal);

		Assert.Contains("beginRequest()", clear, StringComparison.Ordinal);
		Assert.Contains("releaseContext(previousContextId)", clear, StringComparison.Ordinal);
		Assert.Contains("selectedAnchor = null", forget, StringComparison.Ordinal);
		Assert.Contains("expandedAccountId = null", forget, StringComparison.Ordinal);
		Assert.Contains("expandedPathKeys = {}", forget, StringComparison.Ordinal);
		Assert.Contains("revokePreviewObjectUrl(", releaseMemory, StringComparison.Ordinal);
		Assert.Contains("URL.revokeObjectURL(url)", ScriptBody(members, "function revokePreviewObjectUrl(url)"), StringComparison.Ordinal);
		Assert.Contains("delete memberPreviewsByAccount[accountId]", releaseMemory, StringComparison.Ordinal);
		Assert.Contains("delete memberProfilePreviewsByAccount[accountId]", releaseMemory, StringComparison.Ordinal);

		Assert.Contains("startLoad(", refresh, StringComparison.Ordinal);
		Assert.Contains("function loadIsCurrent(request)", navigator, StringComparison.Ordinal);
		Assert.DoesNotContain(">Refresh<", toolbar, StringComparison.Ordinal);
		Assert.DoesNotContain("navigatorView.refresh", session, StringComparison.Ordinal);
		Assert.True(showMembers.IndexOf("if (mountedMembersView())", StringComparison.Ordinal) < showMembers.IndexOf("navigatorView.mount(", StringComparison.Ordinal));
		Assert.DoesNotContain("retained-members-view", session, StringComparison.Ordinal);
		Assert.Contains("membersUiStorageKeyPrefix + accountId.toLowerCase()", session, StringComparison.Ordinal);
		Assert.Contains("renderFrozenSessionAction(\"login\")", session, StringComparison.Ordinal);
	}

	/// <summary>
	/// The tree label follows panel visibility, and a hidden panel leaves the row.
	/// This reads the source. It does not execute the browser.
	/// </summary>
	[Fact]
	public void MembersTree_LabelFollowsVisibilityAndHiddenLeavesTheRow()
	{
		var session = File.ReadAllText(AppSource("js", "legacy-app.js"));
		var members = File.ReadAllText(AppSource("js", "members.js"));
		var style = File.ReadAllText(AppSource("css", "members.css"));
		var sync = ScriptBody(session, "function syncMembersTreePanel(panel, state)");
		var motion = ScriptBody(session, "function treePanelMotionIsImmediate()");
		var workspace = ScriptBody(session, "function showMembersWorkspace()");
		var close = ScriptBody(session, "function closeUnpinnedTree()");
		var toolbarSource = File.ReadAllText(AppSource("js", "member-toolbar.js"));
		var toolbar = ScriptBody(toolbarSource, "function createMemberToolbar(options)");
		var hiddenRule = style.IndexOf(".member-systems-panel[hidden]", StringComparison.Ordinal);
		var overlayRule = style.IndexOf(".member-systems-panel.is-overlay", StringComparison.Ordinal);

		Assert.Contains("systemPanelPinned: true", session, StringComparison.Ordinal);
		Assert.Contains("systemPanelOpen: true", session, StringComparison.Ordinal);
		Assert.DoesNotContain("state.systemPanelPinned = persistedState.systemPanelPinned", session, StringComparison.Ordinal);
		Assert.DoesNotContain("state.systemPanelOpen = persistedState.systemPanelOpen", session, StringComparison.Ordinal);
		Assert.Contains("state.preferredSystemId = persistedState.preferredSystemId", session, StringComparison.Ordinal);
		Assert.Contains("panel.hidden = !visible", sync, StringComparison.Ordinal);
		Assert.Contains("treeMotionToken", sync, StringComparison.Ordinal);
		Assert.Contains("prefers-reduced-motion: reduce", motion, StringComparison.Ordinal);
		Assert.Contains("max-width: 720px", motion, StringComparison.Ordinal);
		Assert.Contains("is-collapsed", sync, StringComparison.Ordinal);
		Assert.Contains("setTreeToggleVisible(systemsButton, visible)", sync, StringComparison.Ordinal);
		Assert.Contains("membersUiState.systemPanelPinned = false", workspace, StringComparison.Ordinal);
		Assert.Contains("membersUiState.systemPanelOpen = false", workspace, StringComparison.Ordinal);
		Assert.Contains("membersUiState.systemPanelOpen = true", workspace, StringComparison.Ordinal);
		Assert.Contains("syncMembersTreePanel(panel, membersUiState)", workspace, StringComparison.Ordinal);
		Assert.Contains("releaseMembersTreeDismiss()", ScriptBody(session, "function releaseCurrentMembersView()"), StringComparison.Ordinal);
		Assert.Contains("membersUiState.systemPanelPinned === true", close, StringComparison.Ordinal);
		Assert.Contains("membersUiState.systemPanelOpen = false", close, StringComparison.Ordinal);
		Assert.Contains("closest(\".member-system-node-button\")", workspace, StringComparison.Ordinal);
		Assert.Contains("closest(\".member-toolbar-tree-toggle\")", workspace, StringComparison.Ordinal);
		Assert.DoesNotContain("treeButton.getAttribute(\"aria-pressed\")", toolbar, StringComparison.Ordinal);
		Assert.DoesNotContain("pressed: treeVisible", toolbar, StringComparison.Ordinal);
		Assert.DoesNotContain("Member details view planned", toolbar, StringComparison.Ordinal);
		Assert.DoesNotContain("createToolbarButton(\"details\"", toolbar, StringComparison.Ordinal);
		Assert.Contains("font-family: inherit;", style, StringComparison.Ordinal);
		Assert.Contains("font-size: 0.8125rem;", style, StringComparison.Ordinal);
		Assert.Contains("output-heading member-page-title", session, StringComparison.Ordinal);
		Assert.Contains(".output-heading.member-page-title", style, StringComparison.Ordinal);
		Assert.Contains("font-weight: 600;", style.Substring(style.IndexOf(".output-heading.member-page-title", StringComparison.Ordinal), 280), StringComparison.Ordinal);
		var cardName = File.ReadAllText(AppSource("css", "legacy-app.css"));
		var nameRule = cardName.IndexOf(".member-name {", StringComparison.Ordinal);
		Assert.True(nameRule >= 0);
		Assert.Contains("font-weight: 400;", cardName.Substring(nameRule, 180), StringComparison.Ordinal);
		Assert.Contains("font-size: 0.8125rem;", cardName.Substring(nameRule, 180), StringComparison.Ordinal);
		var cardNameRule = style.IndexOf(".member-card .member-name {", StringComparison.Ordinal);
		Assert.True(cardNameRule >= 0);
		Assert.Contains("margin-top: 0;", style.Substring(cardNameRule, 160), StringComparison.Ordinal);
		Assert.Contains("calc(0.8125rem + 2pt)", style.Substring(cardNameRule, 160), StringComparison.Ordinal);
		var cardIdentityRule = style.IndexOf(".member-card .member-summary-main .member-identity {", StringComparison.Ordinal);
		Assert.True(cardIdentityRule >= 0);
		Assert.Contains("align-content: center;", style.Substring(cardIdentityRule, 220), StringComparison.Ordinal);
		Assert.Contains("height: 4.25rem;", style.Substring(style.IndexOf(".member-card-preview .member-summary-main .member-identity {", StringComparison.Ordinal), 80), StringComparison.Ordinal);
		var addObject = File.ReadAllText(AppSource("js", "add-object-dialog.js"));
		var addDialog = ScriptBody(addObject, "function present(host, opener, mode, editContext)");
		var addMember = File.ReadAllText(AppSource("js", "add-member-dialog.js"));
		var memberDialog = ScriptBody(addMember, "async function present(host, opener)");
		var forward = ScriptBody(members, "function presentAddMemberDialog(opener, addMode)");
		var openDialog = ScriptBody(members, "function openAddMemberDialog(options)");
		Assert.Contains("addObjectDialog.present(addObjectDialogHost(), opener, addMode)", forward, StringComparison.Ordinal);
		Assert.Contains("addMemberDialog.present(addObjectDialogHost(), opener)", forward, StringComparison.Ordinal);
		Assert.True(openDialog.IndexOf("destroyAddMemberDialog()", StringComparison.Ordinal) < openDialog.IndexOf("presentAddMemberDialog(opener, mode)", StringComparison.Ordinal));
		Assert.Contains("descriptionInput.rows = 5", addDialog, StringComparison.Ordinal);
		Assert.Contains("member-add-dialog member-add-object-dialog", addDialog, StringComparison.Ordinal);
		Assert.Contains("color: \"#3aa655\"", memberDialog, StringComparison.Ordinal);
		Assert.DoesNotContain("memberOnly", addDialog, StringComparison.Ordinal);
		Assert.Contains("layout: \"section\", heading: \"Visible to:\"", addDialog, StringComparison.Ordinal);
		Assert.Contains("layout: \"section\", heading: \"Permissions:\"", addDialog, StringComparison.Ordinal);
		var sharingRule = style.IndexOf(".member-card-preview .member-header-menu,", StringComparison.Ordinal);
		Assert.True(sharingRule >= 0);
		Assert.Contains("width: 100%;", style.Substring(sharingRule, 640), StringComparison.Ordinal);
		Assert.Contains("height: auto;", style.Substring(sharingRule, 640), StringComparison.Ordinal);
		Assert.Contains("max-width: 16rem;", style.Substring(sharingRule, 640), StringComparison.Ordinal);
		Assert.DoesNotContain("11.5rem", style.Substring(sharingRule, 640), StringComparison.Ordinal);
		Assert.DoesNotContain("15.5rem", style.Substring(sharingRule, 640), StringComparison.Ordinal);
		Assert.Contains("inlineMembers: true", addDialog, StringComparison.Ordinal);
		var treeFile = File.ReadAllText(AppSource("js", "dialog-tree.js"));
		var dialogTree = ScriptBody(treeFile, "function renderDialogTree(host, rows, expansion, options)");
		var treeForward = ScriptBody(members, "function renderDialogTree(host, rows, expansion, options)");
		Assert.Contains("dialogTree.renderDialogTree(host, rows, expansion, options)", treeForward, StringComparison.Ordinal);
		Assert.Contains("options.inlineMembers === true", dialogTree, StringComparison.Ordinal);
		Assert.Contains("textContent = \"Members\"", dialogTree, StringComparison.Ordinal);
		var relationshipFile = File.ReadAllText(AppSource("js", "relationship-dialog.js"));
		var relationshipTree = ScriptBody(relationshipFile, "function present(host, opener, sourcePathKey)");
		var relationshipForward = ScriptBody(members, "function presentRelationshipDialog(opener, sourcePathKey)");
		Assert.Contains("relationshipDialog.present(relationshipDialogHost(), opener, sourcePathKey)", relationshipForward, StringComparison.Ordinal);
		Assert.True(openDialog.IndexOf("destroyAddMemberDialog()", StringComparison.Ordinal) < openDialog.IndexOf("presentRelationshipDialog(opener, sourcePathKey)", StringComparison.Ordinal));
		Assert.Contains("inlineMembers: true", relationshipTree, StringComparison.Ordinal);
		Assert.DoesNotContain("data-add-mode", relationshipFile, StringComparison.Ordinal);
		Assert.Contains("data-add-mode", addObject, StringComparison.Ordinal);
		var policyFile = File.ReadAllText(AppSource("js", "policy-dropdown.js"));
		var policyMenu = ScriptBody(policyFile, "function createPolicyDropdown(options)");
		var policyForward = ScriptBody(members, "function createPolicyDropdown(options)");
		var policyChoiceForward = ScriptBody(members, "function policyChoices(kind, includeUnset)");
		var policyHintForward = ScriptBody(members, "function paintInheritanceHint(hint, show, sourceName)");
		Assert.Contains("policyDropdown.createPolicyDropdown(options)", policyForward, StringComparison.Ordinal);
		Assert.Contains("policyDropdown.policyChoices(kind, includeUnset)", policyChoiceForward, StringComparison.Ordinal);
		Assert.Contains("policyDropdown.paintInheritanceHint(hint, show, sourceName)", policyHintForward, StringComparison.Ordinal);
		Assert.Contains("event.key === \"ArrowDown\" || event.key === \"ArrowUp\"", policyMenu, StringComparison.Ordinal);
		Assert.Contains("document.removeEventListener(\"pointerdown\", onPointerDown, true)", policyMenu, StringComparison.Ordinal);
		Assert.DoesNotContain("event.key === \"Home\"", policyMenu, StringComparison.Ordinal);
		Assert.DoesNotContain("customRelationshipTypesByAccount", policyFile, StringComparison.Ordinal);
		Assert.DoesNotContain("holdAccountPreview", policyFile, StringComparison.Ordinal);
		Assert.Contains("\"Change name\"", addDialog, StringComparison.Ordinal);
		Assert.Contains("\"Change description\"", addDialog, StringComparison.Ordinal);
		Assert.Contains("member-object-description-preview", addDialog, StringComparison.Ordinal);
		Assert.Contains("actions.append(save, cancel)", addDialog, StringComparison.Ordinal);
		Assert.Contains("width: 733px;", style, StringComparison.Ordinal);
		Assert.Contains("height: 271px;", style, StringComparison.Ordinal);
		Assert.Contains("width: 660px;", style, StringComparison.Ordinal);
		Assert.Contains("grid-template-columns: 240px minmax(0, 1fr);", style, StringComparison.Ordinal);
		Assert.Contains("height: 240px;", style, StringComparison.Ordinal);
		Assert.Contains("grid-template-columns: 170px 170px;", style, StringComparison.Ordinal);
		Assert.Contains("grid-template-columns: 257px 352px;", style, StringComparison.Ordinal);
		Assert.Contains("height: 111px;", style, StringComparison.Ordinal);
		Assert.Contains("width: 68px;", style, StringComparison.Ordinal);
		Assert.Contains("justify-content: flex-start;", style, StringComparison.Ordinal);
		Assert.Contains("font-synthesis: none;", style, StringComparison.Ordinal);
		var addPolicy = style.IndexOf(".member-add-dialog .member-policy-button,", StringComparison.Ordinal);
		Assert.True(addPolicy >= 0);
		Assert.Contains("font-weight: 400;", style.Substring(addPolicy, 420), StringComparison.Ordinal);
		Assert.DoesNotContain("font-weight: 700", style.Substring(addPolicy, 420), StringComparison.Ordinal);
		var anchor = File.ReadAllText(AppSource("css", "navigator.css"));
		var anchorRule = anchor.IndexOf(".member-map-detail .output-heading {", StringComparison.Ordinal);
		Assert.True(anchorRule >= 0);
		Assert.Contains("font-weight: 400;", anchor.Substring(anchorRule, 220), StringComparison.Ordinal);
		var labelRule = style.IndexOf(".member-profile-field-label {", StringComparison.Ordinal);
		Assert.True(labelRule >= 0);
		Assert.Contains("font-weight: 700;", style.Substring(labelRule, 220), StringComparison.Ordinal);
		Assert.DoesNotContain("font-weight: 800;", style.Substring(labelRule, 220), StringComparison.Ordinal);
		Assert.Contains("color-mix(in srgb, var(--pb-button-bg) 88%, white)", style, StringComparison.Ordinal);
		Assert.Contains("color-mix(in srgb, var(--pb-button-bg) 88%, black)", style, StringComparison.Ordinal);
		Assert.Contains(".member-toolbar .member-toolbar-button:focus-visible", style, StringComparison.Ordinal);
		Assert.True(hiddenRule >= 0);
		Assert.Contains("display: none", style.Substring(hiddenRule, 80), StringComparison.Ordinal);
		Assert.True(overlayRule >= 0);
		Assert.Contains("position: absolute", style.Substring(overlayRule, 120), StringComparison.Ordinal);
		Assert.Contains(".member-systems-panel.is-overlay.is-collapsed", style, StringComparison.Ordinal);
		Assert.Contains("translateX(-100%)", style, StringComparison.Ordinal);
		Assert.Contains("prefers-reduced-motion: reduce", style, StringComparison.Ordinal);
		Assert.Contains(".pb-control-modified", File.ReadAllText(AppSource("css", "base.css")), StringComparison.Ordinal);
		Assert.Contains("color-mix(in srgb, var(--pb-card-control-bg) 88%, white)", style, StringComparison.Ordinal);
		Assert.DoesNotContain(".member-card > .member-summary:hover", style, StringComparison.Ordinal);
		Assert.Contains(".member-card .member-card-fronting[aria-pressed=\"true\"]:hover:not(:disabled)", style, StringComparison.Ordinal);
		var addMenu = ScriptBody(toolbarSource, "function createAddMenu(options)");
		Assert.DoesNotContain("function createAddMenu(", members, StringComparison.Ordinal);
		Assert.DoesNotContain("function createToolbarIcon(", members, StringComparison.Ordinal);
		Assert.Contains("return window.PluralBridge.memberToolbar.createMemberToolbar(options);", members, StringComparison.Ordinal);
		Assert.Contains("window.PluralBridge.memberToolbar.releaseAddMenuHandlers();", members, StringComparison.Ordinal);
		Assert.Contains("window.PluralBridge.memberToolbar.setTreeToggleVisible(button, isVisible);", members, StringComparison.Ordinal);
		var memberAt = addMenu.IndexOf("createAddOption(\"Member\"", StringComparison.Ordinal);
		var systemAt = addMenu.IndexOf("createAddOption(\"System\"", StringComparison.Ordinal);
		var groupAt = addMenu.IndexOf("createAddOption(\"Group\"", StringComparison.Ordinal);
		var placeAt = addMenu.IndexOf("createAddOption(\"Place\"", StringComparison.Ordinal);
		Assert.DoesNotContain("createAddOption(\"Relationship\"", addMenu, StringComparison.Ordinal);
		var relationshipMenu = ScriptBody(toolbarSource, "function createRelationshipMenu(options, addMenu, signal)");
		Assert.Contains("createRelationshipMenu(options, addMenu, addMenuController.signal)", toolbar, StringComparison.Ordinal);
		Assert.Contains("label.textContent = \"Relationships\"", relationshipMenu, StringComparison.Ordinal);
		Assert.Contains("editorLabel.textContent = \"Editor\"", relationshipMenu, StringComparison.Ordinal);
		Assert.Contains("options.toggleAddRelationship()", relationshipMenu, StringComparison.Ordinal);
		Assert.Contains("summary.focus()", relationshipMenu, StringComparison.Ordinal);
		Assert.Contains("createAddOption(\"Edit relationships\"", addMenu, StringComparison.Ordinal);
		Assert.Contains("sourcePathKey: sourcePathKey", addMenu, StringComparison.Ordinal);
		Assert.Contains("relationshipItem.remove()", addMenu, StringComparison.Ordinal);
		Assert.Contains("Add item", addMenu, StringComparison.Ordinal);
		Assert.Contains("M9 5.5 16.5 12 9 18.5", ScriptBody(toolbarSource, "function createMenuChevron()"), StringComparison.Ordinal);
		Assert.Contains("aria-expanded", addMenu, StringComparison.Ordinal);
		Assert.Contains("aria-haspopup", addMenu, StringComparison.Ordinal);
		var addOptionRule = ScriptBody(style, "\n.member-toolbar-add-option {");
		Assert.Contains("font-weight: 400;", addOptionRule, StringComparison.Ordinal);
		Assert.DoesNotContain("font-weight: 600", addOptionRule, StringComparison.Ordinal);
		Assert.DoesNotContain("aria-pressed", addMenu, StringComparison.Ordinal);
		Assert.Contains("ArrowDown", addMenu, StringComparison.Ordinal);
		Assert.True(memberAt >= 0 && memberAt < systemAt && systemAt < groupAt && groupAt < placeAt);
		var navigatorStyle = File.ReadAllText(AppSource("css", "navigator.css"));
		Assert.Contains(".member-systems-panel .member-systems-tree .member-system-node-button.is-active:hover", navigatorStyle, StringComparison.Ordinal);
		Assert.Contains("color-mix(in srgb, var(--pb-accent-22) 88%, white)", navigatorStyle, StringComparison.Ordinal);
		Assert.Contains("color-mix(in srgb, var(--pb-accent-22) 88%, black)", navigatorStyle, StringComparison.Ordinal);
	}

	private static string ScriptBody(string source, string signature)
	{
		var start = source.IndexOf(signature, StringComparison.Ordinal);
		Assert.True(start >= 0, signature);
		var open = source.IndexOf('{', start);
		var depth = 0;
		for (var index = open; index < source.Length; index++)
		{
			if (source[index] == '{')
			{
				depth++;
			}
			else if (source[index] == '}')
			{
				depth--;
				if (depth == 0)
				{
					return source[start..(index + 1)];
				}
			}
		}

		throw new InvalidOperationException("The function body was not closed.");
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
