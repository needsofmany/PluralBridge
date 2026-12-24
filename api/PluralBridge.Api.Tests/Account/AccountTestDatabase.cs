// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.Data.SqlClient;
using Microsoft.Extensions.Configuration;
using Microsoft.Extensions.DependencyInjection;

namespace PluralBridge.Api.Tests.Account;

internal static class AccountTestDatabase
{
	internal static string GetConnectionString()
	{
		using var factory = AccountTestHost.CreateFactory();

		var configuration = factory.Services.GetRequiredService<IConfiguration>();

		return configuration.GetConnectionString(AccountTestGlobals.Database.DefaultConnectionName)
			   ?? throw new InvalidOperationException($"{AccountTestGlobals.Database.DefaultConnectionName} is not configured.");
	}

	internal static async Task CleanupRuntimeTestAccountsAsync()
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			DECLARE @RuntimeAccounts TABLE
			(
				AccountId uniqueidentifier NOT NULL PRIMARY KEY
			);

			INSERT INTO @RuntimeAccounts
			(
				AccountId
			)
			SELECT
				AccountId
			FROM dbo.pb_accounts
			WHERE NormalizedUsername LIKE 'RUNTIME_TEST_%'
				OR NormalizedEmail LIKE '%@EXAMPLE.TEST';

			DECLARE @RuntimeSystems TABLE
			(
				SystemId uniqueidentifier NOT NULL PRIMARY KEY
			);

			INSERT INTO @RuntimeSystems
			(
				SystemId
			)
			SELECT
				SystemId
			FROM dbo.pb_systems
			WHERE SystemName LIKE 'RUNTIME_TEST_SYSTEM_%';

			DELETE memberAudit
			FROM dbo.pb_member_write_audit AS memberAudit
			WHERE memberAudit.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				)
				OR memberAudit.AnchorObjectType = N'system' AND TRY_CONVERT(uniqueidentifier, memberAudit.AnchorObjectId) IN
				(
					SELECT SystemId
					FROM @RuntimeSystems
				);

			DECLARE @RuntimeMembers TABLE (MemberId uniqueidentifier NOT NULL PRIMARY KEY);
			INSERT INTO @RuntimeMembers (MemberId)
			SELECT DISTINCT TRY_CONVERT(uniqueidentifier, p.ChildObjectId)
			FROM dbo.pb_account_object_placements AS p
			WHERE p.ParentObjectType = N'system' AND p.ChildObjectType = N'member'
			  AND TRY_CONVERT(uniqueidentifier, p.ParentObjectId) IN (SELECT SystemId FROM @RuntimeSystems)
			  AND TRY_CONVERT(uniqueidentifier, p.ChildObjectId) IS NOT NULL;

			DELETE p FROM dbo.pb_account_object_placements AS p
			WHERE p.AccountId IN (SELECT AccountId FROM @RuntimeAccounts)
			   OR (p.ParentObjectType = N'system' AND TRY_CONVERT(uniqueidentifier, p.ParentObjectId) IN (SELECT SystemId FROM @RuntimeSystems));

			DELETE members
			FROM dbo.pb_members AS members
			WHERE members.MemberId IN (SELECT MemberId FROM @RuntimeMembers)
			  AND NOT EXISTS (SELECT 1 FROM dbo.pb_account_object_placements AS p
			                  WHERE p.ChildObjectType = N'member'
			                    AND TRY_CONVERT(uniqueidentifier, p.ChildObjectId) = members.MemberId);

			DELETE membershipRoles
			FROM dbo.pb_system_membership_roles AS membershipRoles
			INNER JOIN dbo.pb_system_memberships AS memberships
				ON memberships.SystemMembershipId = membershipRoles.SystemMembershipId
			WHERE memberships.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				)
				OR memberships.SystemId IN
				(
					SELECT SystemId
					FROM @RuntimeSystems
				);

			DELETE objectMemberships
			FROM dbo.pb_object_memberships AS objectMemberships
			WHERE objectMemberships.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				);

			DELETE memberships
			FROM dbo.pb_system_memberships AS memberships
			WHERE memberships.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				)
				OR memberships.SystemId IN
				(
					SELECT SystemId
					FROM @RuntimeSystems
				);

			DELETE relationships
			FROM dbo.pb_system_relationships AS relationships
			WHERE relationships.SystemId IN
				(
					SELECT SystemId
					FROM @RuntimeSystems
				)
				OR relationships.ParentSystemId IN
				(
					SELECT SystemId
					FROM @RuntimeSystems
				);

			DELETE systems
			FROM dbo.pb_systems AS systems
			WHERE systems.SystemId IN
				(
					SELECT SystemId
					FROM @RuntimeSystems
				);

			DELETE auditEvents
			FROM dbo.pb_account_audit_events auditEvents
			WHERE auditEvents.ActorAccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				)
				OR auditEvents.TargetAccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				);

			DELETE codes
			FROM dbo.pb_account_codes codes
			WHERE codes.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				);

			DELETE outbox
			FROM dbo.pb_account_code_delivery_outbox outbox
			WHERE outbox.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				);

			DELETE credentials
			FROM dbo.pb_account_credentials credentials
			WHERE credentials.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				);

			DELETE accounts
			FROM dbo.pb_accounts accounts
			WHERE accounts.AccountId IN
				(
					SELECT AccountId
					FROM @RuntimeAccounts
				);
			""";

		await using var command = new SqlCommand(sql, connection);

		await command.ExecuteNonQueryAsync();
	}

	internal static async Task<RuntimeAccessFixture> CreateRuntimeAccessFixtureAsync(
		Guid accountId,
		string systemName,
		string memberDisplayName,
		string membershipRoleName = "Owner")
	{
		var connectionString = GetConnectionString();
		var systemId = Guid.NewGuid();
		var systemMembershipId = Guid.NewGuid();
		var memberId = Guid.NewGuid();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			DECLARE @ActiveMembershipStatusId int =
			(
				SELECT TOP (1) MembershipStatusId
				FROM dbo.pb_system_membership_statuses
				WHERE StatusName = 'Active'
					AND IsActive = 1
			);

			DECLARE @MembershipRoleId int =
			(
				SELECT TOP (1) RoleId
				FROM dbo.pb_roles
				WHERE RoleName = @MembershipRoleName
					AND IsActive = 1
			);

			IF @ActiveMembershipStatusId IS NULL
				THROW 50001, 'Active membership status was not found.', 1;

			IF @MembershipRoleId IS NULL
				THROW 50002, 'Membership role was not found.', 1;

			INSERT INTO dbo.pb_systems
			(
				SystemId,
				SystemName
			)
			VALUES
			(
				@SystemId,
				@SystemName
			);

			DECLARE @CreatedAtUtc datetime2(3) = SYSUTCDATETIME();

			INSERT INTO dbo.pb_system_memberships
			(
				SystemMembershipId,
				AccountId,
				SystemId,
				MembershipStatusId,
				CreatedAtUtc
			)
			VALUES
			(
				@SystemMembershipId,
				@AccountId,
				@SystemId,
				@ActiveMembershipStatusId,
				@CreatedAtUtc
			);

			INSERT INTO dbo.pb_object_memberships
			(
				AccountId,
				ObjectType,
				ObjectId,
				MembershipStatusId,
				CreatedAtUtc
			)
			VALUES
			(
				@AccountId,
				N'system',
				CONVERT(nvarchar(128), @SystemId),
				@ActiveMembershipStatusId,
				@CreatedAtUtc
			);

			INSERT INTO dbo.pb_system_membership_roles
			(
				SystemMembershipId,
				RoleId
			)
			VALUES
			(
				@SystemMembershipId,
				@MembershipRoleId
			);

			INSERT INTO dbo.pb_members (MemberId, DisplayName)
			VALUES (@MemberId, @MemberDisplayName);

			INSERT INTO dbo.pb_account_object_placements
			    (AccountId, ParentObjectType, ParentObjectId, ChildObjectType, ChildObjectId, CreatedAtUtc)
			VALUES
			    (@AccountId, N'system', CONVERT(nvarchar(36), @SystemId), N'member',
			     CONVERT(nvarchar(36), @MemberId), @CreatedAtUtc);
			""";

		await using var command = new SqlCommand(sql, connection);
		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@SystemId", systemId);
		command.Parameters.AddWithValue("@SystemMembershipId", systemMembershipId);
		command.Parameters.AddWithValue("@MemberId", memberId);
		command.Parameters.AddWithValue("@SystemName", systemName);
		command.Parameters.AddWithValue("@MemberDisplayName", memberDisplayName);
		command.Parameters.AddWithValue("@MembershipRoleName", membershipRoleName);

		await command.ExecuteNonQueryAsync();

		return new RuntimeAccessFixture(
			accountId,
			systemId,
			systemMembershipId,
			memberId,
			systemName,
			memberDisplayName);
	}

	internal sealed record RuntimeAccessFixture(
		Guid AccountId,
		Guid SystemId,
		Guid SystemMembershipId,
		Guid MemberId,
		string SystemName,
		string MemberDisplayName);

	internal static async Task<RuntimeAccountState?> ReadAccountStateAsync(string username)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT
				AccountId,
				AccountStatusId,
				IsEmailVerified,
				NormalizedUsername,
				NormalizedEmail
			FROM dbo.pb_accounts
			WHERE NormalizedUsername = @NormalizedUsername;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@NormalizedUsername", username.ToUpperInvariant());

		await using var reader = await command.ExecuteReaderAsync();

		if (!await reader.ReadAsync())
		{
			return null;
		}

		return new RuntimeAccountState(
			reader.GetGuid(0),
			reader.GetInt32(1),
			reader.GetBoolean(2),
			reader.GetString(3),
			reader.GetString(4));
	}

	internal static async Task<RuntimeAccountCodeState?> ReadLatestAccountCodeStateAsync(
		Guid accountId,
		string codePurpose,
		string destinationType,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT TOP (1)
				AccountCodeId,
				AccountId,
				CodePurpose,
				DestinationType,
				DestinationNormalized,
				CodeHash,
				CodeHashAlgorithm,
				CodeHashVersion
			FROM dbo.pb_account_codes
			WHERE AccountId = @AccountId
				AND CodePurpose = @CodePurpose
				AND DestinationType = @DestinationType
				AND DestinationNormalized = @DestinationNormalized
			ORDER BY CreatedAtUtc DESC;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@CodePurpose", codePurpose);
		command.Parameters.AddWithValue("@DestinationType", destinationType);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		await using var reader = await command.ExecuteReaderAsync();

		if (!await reader.ReadAsync())
		{
			return null;
		}

		return new RuntimeAccountCodeState(
			reader.GetGuid(0),
			reader.GetGuid(1),
			reader.GetString(2),
			reader.GetString(3),
			reader.GetString(4),
			(byte[])reader["CodeHash"],
			reader.GetString(6),
			reader.GetInt32(7));
	}

	internal sealed record RuntimeAccountCodeState(
		Guid AccountCodeId,
		Guid AccountId,
		string CodePurpose,
		string DestinationType,
		string DestinationNormalized,
		byte[] CodeHash,
		string CodeHashAlgorithm,
		int CodeHashVersion);

	internal static async Task<int> CountCredentialRowsAsync(Guid accountId)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_account_credentials
			WHERE AccountId = @AccountId;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal sealed record RuntimeAccountState(
		Guid AccountId,
		int AccountStatusId,
		bool IsEmailVerified,
		string NormalizedUsername,
		string NormalizedEmail);

	internal static async Task<int> CountRegistrationVerificationCodeRowsAsync(
		Guid accountId,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_account_codes
			WHERE AccountId = @AccountId
				AND CodePurpose = @CodePurpose
				AND DestinationType = @DestinationType
				AND DestinationNormalized = @DestinationNormalized;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@CodePurpose", AccountTestGlobals.CodePurposes.RegistrationVerification);
		command.Parameters.AddWithValue("@DestinationType", AccountTestGlobals.DestinationTypes.Email);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal static async Task<int> CountAccountsByNormalizedUsernameAsync(string normalizedUsername)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_accounts
			WHERE NormalizedUsername = @NormalizedUsername;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@NormalizedUsername", normalizedUsername);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal static async Task<int> CountAccountsByNormalizedEmailAsync(string normalizedEmail)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_accounts
			WHERE NormalizedEmail = @NormalizedEmail;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@NormalizedEmail", normalizedEmail);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal static async Task<int> CountAuditRowsAsync(Guid accountId, string eventName)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_account_audit_events
			WHERE TargetAccountId = @AccountId
				AND EventName = @EventName;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@EventName", eventName);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal static async Task<int> CountRegistrationVerificationCodeRowsByDestinationAsync(string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_account_codes
			WHERE CodePurpose = @CodePurpose
				AND DestinationType = @DestinationType
				AND DestinationNormalized = @DestinationNormalized;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@CodePurpose", AccountTestGlobals.CodePurposes.RegistrationVerification);
		command.Parameters.AddWithValue("@DestinationType", AccountTestGlobals.DestinationTypes.Email);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal static async Task<RuntimeCodeDeliveryOutboxState?> ReadLatestCodeDeliveryOutboxStateAsync(
		Guid accountId,
		string codePurpose,
		string destinationType,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT TOP (1)
				OutboxId,
				AccountId,
				CodePurpose,
				DestinationType,
				DestinationNormalized,
				PlaintextCode,
				CorrelationId,
				ConsumedForTestAtUtc
			FROM dbo.pb_account_code_delivery_outbox
			WHERE AccountId = @AccountId
				AND CodePurpose = @CodePurpose
				AND DestinationType = @DestinationType
				AND DestinationNormalized = @DestinationNormalized
			ORDER BY CreatedAtUtc DESC;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@CodePurpose", codePurpose);
		command.Parameters.AddWithValue("@DestinationType", destinationType);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		await using var reader = await command.ExecuteReaderAsync();

		if (!await reader.ReadAsync())
		{
			return null;
		}

		return new RuntimeCodeDeliveryOutboxState(
			reader.GetGuid(0),
			reader.GetGuid(1),
			reader.GetString(2),
			reader.GetString(3),
			reader.GetString(4),
			reader.GetString(5),
			reader.GetString(6),
			reader.IsDBNull(7) ? null : reader.GetDateTime(7));
	}

	internal sealed record RuntimeCodeDeliveryOutboxState(
		Guid OutboxId,
		Guid AccountId,
		string CodePurpose,
		string DestinationType,
		string DestinationNormalized,
		string PlaintextCode,
		string CorrelationId,
		DateTime? ConsumedForTestAtUtc);

	internal static async Task ActivateRuntimeTestAccountAsync(Guid accountId)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			UPDATE dbo.pb_accounts
			SET
				AccountStatusId = 1,
				IsEmailVerified = 1,
				UpdatedAtUtc = SYSUTCDATETIME()
			WHERE AccountId = @AccountId;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);

		await command.ExecuteNonQueryAsync();
	}

	internal static async Task<RuntimeCodeConsumptionState?> ReadLatestCodeConsumptionStateAsync(
		Guid accountId,
		string codePurpose,
		string destinationType,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT TOP (1)
				AccountCodeId,
				AccountId,
				CodePurpose,
				DestinationType,
				DestinationNormalized,
				ConsumedAtUtc,
				AttemptCount,
				MaxAttempts
			FROM dbo.pb_account_codes
			WHERE AccountId = @AccountId
				AND CodePurpose = @CodePurpose
				AND DestinationType = @DestinationType
				AND DestinationNormalized = @DestinationNormalized
			ORDER BY CreatedAtUtc DESC;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@CodePurpose", codePurpose);
		command.Parameters.AddWithValue("@DestinationType", destinationType);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		await using var reader = await command.ExecuteReaderAsync();

		if (!await reader.ReadAsync())
		{
			return null;
		}

		return new RuntimeCodeConsumptionState(
			reader.GetGuid(0),
			reader.GetGuid(1),
			reader.GetString(2),
			reader.GetString(3),
			reader.GetString(4),
			reader.IsDBNull(5) ? null : reader.GetDateTime(5),
			reader.GetInt32(6),
			reader.GetInt32(7));
	}

	internal sealed record RuntimeCodeConsumptionState(
		Guid AccountCodeId,
		Guid AccountId,
		string CodePurpose,
		string DestinationType,
		string DestinationNormalized,
		DateTime? ConsumedAtUtc,
		int AttemptCount,
		int MaxAttempts);

	internal static async Task ExpireLatestAccountCodeAsync(
		Guid accountId,
		string codePurpose,
		string destinationType,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			WITH LatestCode AS
			(
				SELECT TOP (1)
					AccountCodeId
				FROM dbo.pb_account_codes
				WHERE AccountId = @AccountId
					AND CodePurpose = @CodePurpose
					AND DestinationType = @DestinationType
					AND DestinationNormalized = @DestinationNormalized
				ORDER BY CreatedAtUtc DESC
			)
			UPDATE codes
			SET ExpiresAtUtc = DATEADD(minute, -1, SYSUTCDATETIME())
			FROM dbo.pb_account_codes codes
			INNER JOIN LatestCode latestCode
				ON latestCode.AccountCodeId = codes.AccountCodeId;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@CodePurpose", codePurpose);
		command.Parameters.AddWithValue("@DestinationType", destinationType);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		await command.ExecuteNonQueryAsync();
	}

	internal static async Task MaxOutLatestAccountCodeAttemptsAsync(
		Guid accountId,
		string codePurpose,
		string destinationType,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			WITH LatestCode AS
			(
				SELECT TOP (1)
					AccountCodeId
				FROM dbo.pb_account_codes
				WHERE AccountId = @AccountId
					AND CodePurpose = @CodePurpose
					AND DestinationType = @DestinationType
					AND DestinationNormalized = @DestinationNormalized
				ORDER BY CreatedAtUtc DESC
			)
			UPDATE codes
			SET AttemptCount = MaxAttempts
			FROM dbo.pb_account_codes codes
			INNER JOIN LatestCode latestCode
				ON latestCode.AccountCodeId = codes.AccountCodeId;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);
		command.Parameters.AddWithValue("@CodePurpose", codePurpose);
		command.Parameters.AddWithValue("@DestinationType", destinationType);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		await command.ExecuteNonQueryAsync();
	}

	internal static async Task<DateTime?> ReadLastLoginAtUtcAsync(Guid accountId)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT LastLoginAtUtc
			FROM dbo.pb_accounts
			WHERE AccountId = @AccountId;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);

		var result = await command.ExecuteScalarAsync();

		return result is DBNull or null
			? null
			: (DateTime)result;
	}

	internal static async Task<int> CountAccountCodeRowsByPurposeAndDestinationAsync(
		string codePurpose,
		string destinationType,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_account_codes
			WHERE CodePurpose = @CodePurpose
				AND DestinationType = @DestinationType
				AND DestinationNormalized = @DestinationNormalized;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@CodePurpose", codePurpose);
		command.Parameters.AddWithValue("@DestinationType", destinationType);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal static async Task<int> CountCodeDeliveryOutboxRowsByPurposeAndDestinationAsync(
		string codePurpose,
		string destinationType,
		string destinationNormalized)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT COUNT_BIG(1)
			FROM dbo.pb_account_code_delivery_outbox
			WHERE CodePurpose = @CodePurpose
				AND DestinationType = @DestinationType
				AND DestinationNormalized = @DestinationNormalized;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@CodePurpose", codePurpose);
		command.Parameters.AddWithValue("@DestinationType", destinationType);
		command.Parameters.AddWithValue("@DestinationNormalized", destinationNormalized);

		var result = await command.ExecuteScalarAsync();

		return Convert.ToInt32(result);
	}

	internal static async Task DisableRuntimeTestAccountAsync(Guid accountId)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			UPDATE accounts
			SET
				accounts.AccountStatusId = statuses.AccountStatusId,
				accounts.UpdatedAtUtc = SYSUTCDATETIME()
			FROM dbo.pb_accounts AS accounts
			INNER JOIN dbo.pb_account_statuses AS statuses
				ON statuses.StatusName = 'Disabled'
			WHERE accounts.AccountId = @AccountId;
			""";

		await using var command = new SqlCommand(sql, connection);

		command.Parameters.AddWithValue("@AccountId", accountId);

		await command.ExecuteNonQueryAsync();
	}

	internal static async Task<string?> ReadAccountDisplayNameAsync(Guid accountId)
	{
		var connectionString = GetConnectionString();

		await using var connection = new SqlConnection(connectionString);
		await connection.OpenAsync();

		const string sql = """
			SELECT DisplayName
			FROM dbo.pb_accounts
			WHERE AccountId = @AccountId;
			""";

		await using var command = new SqlCommand(sql, connection);
		command.Parameters.AddWithValue("@AccountId", accountId);

		var result = await command.ExecuteScalarAsync();

		return result is DBNull or null
			? null
			: (string)result;
	}
}
