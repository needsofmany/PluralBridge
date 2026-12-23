	// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.Data.SqlClient;
using System.Diagnostics;
using System.Security.Claims;

namespace PluralBridge.Api.Controllers
{
	internal static class AccessContextHelper
	{
		private const string MemberWriteOwnerRoleName = "Owner";

		/// <summary>
		/// Returns an account record by email address.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="email">The account email address.</param>
		/// <returns>The matching account record, or null when no account is found.</returns>
		internal static async Task<Account?> ReadAccountByEmailAsync(
			SqlConnection connection,
			string email)
		{
			const string sql = """
			                   SELECT TOP (1)
			                       a.AccountId,
			                       a.Email,
			                       a.DisplayName,
			                       a.AccountStatusId,
			                       s.StatusName,
			                       s.StatusDesc,
			                       s.DisplayOrder,
			                       s.IsActive,
			                       a.CreatedAtUtc,
			                       a.UpdatedAtUtc
			                   FROM dbo.pb_accounts AS a
			                   INNER JOIN dbo.pb_account_statuses AS s
			                       ON s.AccountStatusId = a.AccountStatusId
			                   WHERE a.Email = @Email
			                   ORDER BY a.CreatedAtUtc, a.AccountId;
			                   """;

			await using SqlCommand command = new(sql, connection);
			command.Parameters.AddWithValue("@Email", email);

			await using var reader = await command.ExecuteReaderAsync();

			if (!await reader.ReadAsync())
			{
				return null;
			}

			var accountStatus = new AccountStatus(
				reader.GetInt32(3),
				reader.GetString(4),
				reader.GetString(5),
				reader.GetInt32(6),
				reader.GetBoolean(7));

			return new Account(
				reader.GetGuid(0),
				reader.GetString(1),
				reader.GetString(2),
				reader.GetInt32(3),
				accountStatus,
				reader.GetDateTime(8),
				reader.IsDBNull(9) ? null : reader.GetDateTime(9));
		}

		/// <summary>
		/// Returns an account record by account identifier.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="accountId">The account identifier.</param>
		/// <returns>The matching account record, or null when no account is found.</returns>
		/// <param name="cancellationToken">Cancels the account read. The default does not cancel.</param>
		/// <param name="transaction">The snapshot transaction for an opening build. Existing callers leave it unset.</param>
		internal static async Task<Account?> ReadAccountByIdAsync(
			SqlConnection connection,
			Guid accountId,
			CancellationToken cancellationToken = default,
			SqlTransaction? transaction = null)
		{
			const string sql = """
			                   SELECT TOP (1)
			                       a.AccountId,
			                       a.Email,
			                       a.DisplayName,
			                       a.AccountStatusId,
			                       s.StatusName,
			                       s.StatusDesc,
			                       s.DisplayOrder,
			                       s.IsActive,
			                       a.CreatedAtUtc,
			                       a.UpdatedAtUtc
			                   FROM dbo.pb_accounts AS a
			                   INNER JOIN dbo.pb_account_statuses AS s
			                       ON s.AccountStatusId = a.AccountStatusId
			                   WHERE a.AccountId = @AccountId;
			                   """;

			await using SqlCommand command = transaction == null
				? new SqlCommand(sql, connection)
				: new SqlCommand(sql, connection, transaction);
			command.Parameters.AddWithValue("@AccountId", accountId);

			await using var reader = await command.ExecuteReaderAsync(cancellationToken);

			if (!await reader.ReadAsync(cancellationToken))
			{
				return null;
			}

			var accountStatus = new AccountStatus(
				reader.GetInt32(3),
				reader.GetString(4),
				reader.GetString(5),
				reader.GetInt32(6),
				reader.GetBoolean(7));

			return new Account(
				reader.GetGuid(0),
				reader.GetString(1),
				reader.GetString(2),
				reader.GetInt32(3),
				accountStatus,
				reader.GetDateTime(8),
				reader.IsDBNull(9) ? null : reader.GetDateTime(9));
		}

		/// <summary>
		/// Reads all active system object memberships for one account.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="accountId">The account identifier.</param>
		/// <returns>The active system memberships for the account.</returns>
		private static async Task<IReadOnlyList<SystemMembership>> ReadActiveMembershipsAsync(
			SqlConnection connection,
			Guid accountId)
		{
			const string sql = """
                       SELECT
                           m.SystemMembershipId,
                           om.AccountId,
                           TRY_CONVERT(uniqueidentifier, om.ObjectId) AS SystemId,
                           om.MembershipStatusId,
                           s.StatusName,
                           s.StatusDesc,
                           s.DisplayOrder,
                           s.IsActive,
                           om.CreatedAtUtc,
                           om.UpdatedAtUtc
                       FROM dbo.pb_object_memberships AS om
                       INNER JOIN dbo.pb_system_membership_statuses AS s
                           ON s.MembershipStatusId = om.MembershipStatusId
                       INNER JOIN dbo.pb_system_memberships AS m
                           ON m.AccountId = om.AccountId
                          AND m.SystemId = TRY_CONVERT(uniqueidentifier, om.ObjectId)
                          AND m.MembershipStatusId = om.MembershipStatusId
                          AND m.CreatedAtUtc = om.CreatedAtUtc
                       WHERE om.AccountId = @AccountId
                         AND om.ObjectType = 'system'
                         AND TRY_CONVERT(uniqueidentifier, om.ObjectId) IS NOT NULL
                         AND s.StatusName = 'Active'
                       ORDER BY om.CreatedAtUtc, m.SystemMembershipId;
                       """;

			await using var command = new SqlCommand(sql, connection);
			command.Parameters.AddWithValue("@AccountId", accountId);

			var membershipsWithoutRoles = new List<(Guid SystemMembershipId, Guid AccountId, Guid SystemId, int MembershipStatusId, MembershipStatus MembershipStatus, DateTime CreatedAtUtc, DateTime? UpdatedAtUtc)>();

			await using (var reader = await command.ExecuteReaderAsync())
			{
				while (await reader.ReadAsync())
				{
					var membershipStatusId = reader.GetInt32(3);

					var membershipStatus = new MembershipStatus(
						membershipStatusId,
						reader.GetString(4),
						reader.IsDBNull(5) ? string.Empty : reader.GetString(5),
						reader.GetInt32(6),
						reader.GetBoolean(7));

					membershipsWithoutRoles.Add((
						reader.GetGuid(0),
						reader.GetGuid(1),
						reader.GetGuid(2),
						membershipStatusId,
						membershipStatus,
						reader.GetDateTime(8),
						reader.IsDBNull(9) ? null : reader.GetDateTime(9)));
				}
			}

			if (membershipsWithoutRoles.Count == 0)
			{
				return [];
			}

			var memberships = new List<SystemMembership>(membershipsWithoutRoles.Count);

			foreach (var membership in membershipsWithoutRoles)
			{
				var roles = await ReadRolesForMembershipAsync(
					connection,
					membership.SystemMembershipId);

				memberships.Add(new SystemMembership(
					membership.SystemMembershipId,
					membership.AccountId,
					membership.SystemId,
					membership.MembershipStatusId,
					membership.MembershipStatus,
					roles,
					membership.CreatedAtUtc,
					membership.UpdatedAtUtc));
			}

			return memberships;
		}

		/// <summary>
		/// Reads all roles attached to one system membership.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="systemMembershipId">The system membership identifier.</param>
		/// <returns>The active roles attached to the system membership.</returns>
		private static async Task<IReadOnlyList<Role>> ReadRolesForMembershipAsync(
			SqlConnection connection,
			Guid systemMembershipId)
		{
			const string sql = """
			                   SELECT
			                       r.RoleId,
			                       r.RoleName,
			                       r.RoleDesc,
			                       r.DisplayOrder,
			                       r.IsActive
			                   FROM dbo.pb_system_membership_roles AS mr
			                   INNER JOIN dbo.pb_roles AS r
			                       ON r.RoleId = mr.RoleId
			                   WHERE mr.SystemMembershipId = @SystemMembershipId
			                   ORDER BY r.DisplayOrder, r.RoleName, r.RoleId;
			                   """;

			await using var command = new SqlCommand(sql, connection);
			command.Parameters.AddWithValue("@SystemMembershipId", systemMembershipId);

			var roles = new List<Role>();

			await using var reader = await command.ExecuteReaderAsync();

			while (await reader.ReadAsync())
			{
				roles.Add(new Role(
					reader.GetInt32(0),
					reader.GetString(1),
					reader.IsDBNull(2) ? string.Empty : reader.GetString(2),
					reader.GetInt32(3),
					reader.GetBoolean(4)));
			}

			return roles;
		}

		/// <summary>
		/// Resolves the current account and its available system memberships.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="requestTrace">The optional Level 1 diagnostic trace context for the current request spine.</param>
		/// <param name="logger">The optional logger used to emit safe Level 1 diagnostic trace facts.</param>
		/// <returns>The resolved access context, or null when the current account cannot be resolved.</returns>
		internal static async Task<AccessContext?> ResolveCurrentAccessAsync(
			SqlConnection connection,
			ClaimsPrincipal user,
			RequestTraceContext? requestTrace = null,
			ILogger? logger = null)
		{
			var accountStopwatch = Stopwatch.StartNew();

			requestTrace?.LogStage(
				logger!,
				"account_resolution",
				"started");

			var currentAccount = await ResolveCurrentAccountAsync(connection, user);

			accountStopwatch.Stop();
			if (currentAccount is not null)
			{
				requestTrace?.RememberAccount(currentAccount.AccountId);
			}

			requestTrace?.LogStage(
				logger!,
				"account_resolution",
				currentAccount is null ? "failed" : "completed",
				accountStopwatch.Elapsed);

			if (currentAccount is null)
			{
				return null;
			}

			var membershipStopwatch = Stopwatch.StartNew();

			requestTrace?.LogStage(
				logger!,
				"membership_resolution",
				"started");

			IReadOnlyList<SystemMembership> membershipAccess;
			try
			{
				membershipAccess = await ResolveMembershipAccessAsync(
					connection,
					currentAccount);

				membershipStopwatch.Stop();

				requestTrace?.LogStage(
					logger!,
					"membership_resolution",
					"completed",
					membershipStopwatch.Elapsed);
			}
			catch (Exception failure)
			{
				membershipStopwatch.Stop();

				requestTrace?.LogStage(
					logger!,
					"membership_resolution",
					"failed",
					membershipStopwatch.Elapsed,
					failure);

				throw;
			}

			var currentSystemStopwatch = Stopwatch.StartNew();

			requestTrace?.LogStage(
				logger!,
				"current_system_resolution",
				"started");

			var currentSystem = await ResolveCurrentSystemFromMembershipAccessAsync(
				connection,
				membershipAccess,
				CancellationToken.None);

			currentSystemStopwatch.Stop();

			requestTrace?.LogStage(
				logger!,
				"current_system_resolution",
				currentSystem is null ? "failed" : "completed",
				currentSystemStopwatch.Elapsed);

			CurrentObject? currentObject = currentSystem is null
				? null
				: new CurrentObject(
					"system",
					currentSystem.SystemId.ToString(),
					currentSystem.SystemName);

			return new AccessContext(
				currentAccount,
				membershipAccess,
				currentObject,
				currentSystem);
		}

		/// <summary>
		/// Resolves the current system from the account's membership access.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="membershipAccess">The system memberships available to the current account.</param>
		/// <param name="cancellationToken">The cancellation token.</param>
		/// <returns>The current system, or null when no membership is available.</returns>
		internal static async Task<CurrentSystem?> ResolveCurrentSystemFromMembershipAccessAsync(
			SqlConnection connection,
			IReadOnlyList<SystemMembership> membershipAccess,
			CancellationToken cancellationToken)
		{
			var currentMembership = membershipAccess.FirstOrDefault();

			if (currentMembership is null)
			{
				return null;
			}

			return await ResolveCurrentSystemAsync(
				connection,
				currentMembership.SystemId,
				currentMembership.SystemMembershipId,
				cancellationToken);
		}

		/// <summary>
		/// Checks whether the current account has active membership access to the current system.
		/// </summary>
		/// <param name="accessContext">The resolved access context for the current request.</param>
		/// <param name="requestTrace">The optional Level 1 diagnostic trace context for the current request spine.</param>
		/// <param name="logger">The optional logger used to emit safe Level 1 diagnostic trace facts.</param>
		/// <returns>True when the current account has active membership access to the current system; otherwise, false.</returns>
		internal static bool IsAuthorizedForCurrentSystem(
			AccessContext accessContext,
			RequestTraceContext? requestTrace = null,
			ILogger? logger = null)
		{
			var authorizationStopwatch = Stopwatch.StartNew();

			requestTrace?.LogStage(
				logger!,
				"authorization_check",
				"started");

			var currentSystem = accessContext.CurrentSystem;
			var isAuthorized = currentSystem is not null
				&& accessContext.MembershipAccess.Any(membership =>
				membership.SystemId == currentSystem.SystemId
				&& membership.SystemMembershipId == currentSystem.SystemMembershipId
				&& membership.MembershipStatus.IsActive
				&& string.Equals(
					membership.MembershipStatus.StatusName,
					"Active",
					StringComparison.OrdinalIgnoreCase));

			authorizationStopwatch.Stop();

			requestTrace?.LogStage(
				logger!,
				"authorization_check",
				isAuthorized ? "allowed" : "denied",
				authorizationStopwatch.Elapsed);

			return isAuthorized;
		}

		/// <summary>
		/// Checks whether the current account can write members in the current system.
		/// </summary>
		/// <param name="accessContext">The resolved access context for the current request.</param>
		/// <param name="requestTrace">The optional Level 1 diagnostic trace context for the current request spine.</param>
		/// <param name="logger">The optional logger used to emit safe Level 1 diagnostic trace facts.</param>
		/// <returns>True when the current account has active current-system membership with a write role; otherwise, false.</returns>
		internal static bool IsAuthorizedForMemberWrite(
			AccessContext accessContext,
			RequestTraceContext? requestTrace = null,
			ILogger? logger = null)
		{
			var authorizationStopwatch = Stopwatch.StartNew();

			requestTrace?.LogStage(
				logger!,
				"member_write_authorization_check",
				"started");

			var currentSystem = accessContext.CurrentSystem;
			var isAuthorized = currentSystem is not null
				&& accessContext.MembershipAccess.Any(membership =>
				membership.SystemId == currentSystem.SystemId
				&& membership.SystemMembershipId == currentSystem.SystemMembershipId
				&& membership.MembershipStatus.IsActive
				&& string.Equals(
					membership.MembershipStatus.StatusName,
					"Active",
					StringComparison.OrdinalIgnoreCase)
				&& membership.Roles.Any(role =>
					role.IsActive
					&& string.Equals(
						role.RoleName,
						MemberWriteOwnerRoleName,
						StringComparison.OrdinalIgnoreCase)));

			authorizationStopwatch.Stop();

			requestTrace?.LogStage(
				logger!,
				"member_write_authorization_check",
				isAuthorized ? "allowed" : "denied",
				authorizationStopwatch.Elapsed);

			return isAuthorized;
		}

		/// <summary>
		/// Resolves the authenticated account for the Chapter 2 safe-spine path.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="user">The authenticated principal for the current request.</param>
		/// <returns>The authenticated account, or null when the account identifier is absent, malformed, or unknown.</returns>
		/// <param name="cancellationToken">Cancels the account read.</param>
		/// <param name="transaction">The snapshot transaction for an opening build. Existing callers leave it unset.</param>
		internal static async Task<Account?> ResolveCurrentAccountAsync(
			SqlConnection connection,
			ClaimsPrincipal user,
			CancellationToken cancellationToken = default,
			SqlTransaction? transaction = null)
		{
			var accountIdValue = user.FindFirstValue(ClaimTypes.NameIdentifier);

			if (!Guid.TryParse(accountIdValue, out var accountId))
			{
				return null;
			}

			return await ReadAccountByIdAsync(connection, accountId, cancellationToken, transaction);
		}

		/// <summary>
		/// Resolves the active system memberships available to the current account.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="currentAccount">The resolved current account.</param>
		/// <returns>The active system memberships available to the current account.</returns>
		internal static async Task<IReadOnlyList<SystemMembership>> ResolveMembershipAccessAsync(
			SqlConnection connection,
			Account currentAccount)
		{
			var memberships = await ReadActiveMembershipsAsync(
				connection,
				currentAccount.AccountId);

			return memberships;
		}

		/// <summary>
		/// Reads the current system using the resolved system and membership identifiers.
		/// </summary>
		/// <param name="connection">The current database connection.</param>
		/// <param name="systemId">The system identifier resolved from membership access.</param>
		/// <param name="systemMembershipId">The system membership identifier.</param>
		/// <param name="cancellationToken">The cancellation token.</param>
		/// <returns>The current system, or null when no matching system is found.</returns>
		internal static async Task<CurrentSystem?> ResolveCurrentSystemAsync(
			SqlConnection connection,
			Guid systemId,
			Guid systemMembershipId,
			CancellationToken cancellationToken)
		{
			const string sql = """
			                   SELECT TOP (1)
			                       s.SystemId,
			                       s.SystemName
			                   FROM dbo.pb_systems AS s
			                   WHERE s.SystemId = @SystemId;
			                   """;

			await using var command = new SqlCommand(sql, connection);
			command.Parameters.AddWithValue("@SystemId", systemId);

			using var reader = await command.ExecuteReaderAsync(cancellationToken);

			if (!await reader.ReadAsync(cancellationToken))
			{
				return null;
			}

			return new CurrentSystem(
				reader.GetGuid(reader.GetOrdinal("SystemId")),
				reader.IsDBNull(reader.GetOrdinal("SystemName"))
					? null
					: reader.GetString(reader.GetOrdinal("SystemName")),
				systemMembershipId);
		}

		/// <summary>
		/// Holds the current account, its membership list, and optional focus.
		/// </summary>
		/// <param name="CurrentAccount"></param>
		/// <param name="MembershipAccess">The system memberships available to the current account.</param>
		/// <param name="CurrentObject">The focused object, or null when none is resolved.</param>
		/// <param name="CurrentSystem">The system projection of focus, or null when none is resolved.</param>
		internal sealed record AccessContext(
			Account CurrentAccount,
			IReadOnlyList<SystemMembership> MembershipAccess,
			CurrentObject? CurrentObject,
			CurrentSystem? CurrentSystem);

		/// <summary>
		/// Represents the focused object for the request as an open type and id.
		/// </summary>
		/// <param name="ObjectType"></param>
		/// <param name="ObjectId"></param>
		/// <param name="DisplayName"></param>
		internal sealed record CurrentObject(
			string ObjectType,
			string ObjectId,
			string? DisplayName);

		/// <summary>
		/// Represents one account status row.
		/// </summary>
		/// <param name="AccountStatusId"></param>
		/// <param name="StatusName"></param>
		/// <param name="StatusDesc"></param>
		/// <param name="DisplayOrder"></param>
		/// <param name="IsActive"></param>
		internal sealed record AccountStatus(
			int AccountStatusId,
			string StatusName,
			string StatusDesc,
			int DisplayOrder,
			bool IsActive);

		/// <summary>
		/// Represents the account principal used for login identity.
		/// </summary>
		/// <param name="AccountId">The account identifier.</param>
		/// <param name="Email"></param>
		/// <param name="DisplayName"></param>
		/// <param name="AccountStatusId"></param>
		/// <param name="AccountStatus"></param>
		/// <param name="CreatedAtUtc"></param>
		/// <param name="UpdatedAtUtc"></param>
		internal sealed record Account(
			Guid AccountId,
			string Email,
			string DisplayName,
			int AccountStatusId,
			AccountStatus AccountStatus,
			DateTime CreatedAtUtc,
			DateTime? UpdatedAtUtc);

		/// <summary>
		/// Represents a permission role attached to a system membership.
		/// </summary>
		/// <param name="RoleId"></param>
		/// <param name="RoleName"></param>
		/// <param name="RoleDesc"></param>
		/// <param name="DisplayOrder"></param>
		/// <param name="IsActive"></param>
		internal sealed record Role(
			int RoleId,
			string RoleName,
			string RoleDesc,
			int DisplayOrder,
			bool IsActive);

		/// <summary>
		/// Represents the status of a system membership for an account.
		/// </summary>
		/// <param name="MembershipStatusId">The system membership identifier.</param>
		/// <param name="StatusName"></param>
		/// <param name="StatusDesc"></param>
		/// <param name="DisplayOrder"></param>
		/// <param name="IsActive"></param>
		internal sealed record MembershipStatus(
			int MembershipStatusId,
			string StatusName,
			string StatusDesc,
			int DisplayOrder,
			bool IsActive);


		/// <summary>
		/// Represents one account-to-system membership.
		/// </summary>
		/// <param name="SystemMembershipId"></param>
		/// <param name="AccountId">The account identifier.</param>
		/// <param name="SystemId"></param>
		/// <param name="MembershipStatusId"></param>
		/// <param name="MembershipStatus"></param>
		/// <param name="Roles"></param>
		/// <param name="CreatedAtUtc"></param>
		/// <param name="UpdatedAtUtc"></param>
		internal sealed record SystemMembership(
			Guid SystemMembershipId,
			Guid AccountId,
			Guid SystemId,
			int MembershipStatusId,
			MembershipStatus MembershipStatus,
			IReadOnlyList<Role> Roles,
			DateTime CreatedAtUtc,
			DateTime? UpdatedAtUtc);

		/// <summary>
		/// Represents the currently resolved system for the request.
		/// </summary>
		/// <param name="SystemId"></param>
		/// <param name="SystemName"></param>
		/// <param name="SystemMembershipId"></param>
		internal sealed record CurrentSystem(
			Guid SystemId,
			string? SystemName,
			Guid SystemMembershipId);
	}
}
