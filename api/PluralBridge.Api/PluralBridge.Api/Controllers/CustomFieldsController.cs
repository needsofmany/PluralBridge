// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using System.Diagnostics;
using System.Data.Common;

namespace PluralBridge.Api.Controllers;

/// <summary>
/// Provides the read-only custom fields endpoint for the Phase 3 protected API surface.
/// The requested system must be the current protected system. The rows belong to that system's account.
/// </summary>
[ApiController]
[Authorize]
[Route(Globals.customFieldsRoute)]
public sealed class CustomFieldsController(
	IConfiguration configuration,
	ILogger<CustomFieldsController> logger) : ControllerBase
{
	/// <summary>
	/// Returns the current account's custom fields when the requested system matches
	/// the current protected AccessContext system.
	/// </summary>
	/// <param name="systemId">The PluralBridge system identifier from the route.</param>
	/// <returns>
	/// HTTP 200 with custom field rows, total count, and read-only capability metadata when authorized.
	/// </returns>
	[HttpGet]
	public async Task<IActionResult> Get(Guid systemId)
	{
		var requestTrace = RequestTraceContext.Create(HttpContext);

		try
		{
			var connectionString = configuration.GetConnectionString(Globals.connectionString);

			if (string.IsNullOrWhiteSpace(connectionString))
			{
				requestTrace.LogStage(
					logger,
					nameof(LogStageParts.error_path),
					nameof(LogStageParts.reached));

				return Problem(
					title: Globals.missingConnectionString,
					detail: Globals.missingConnStringDetail,
					statusCode: StatusCodes.Status500InternalServerError);
			}

			await using var connection = new SqlConnection(connectionString);
			await connection.OpenAsync();

			var accessContext = await AccessContextHelper.ResolveCurrentAccessAsync(
				connection,
				User,
				requestTrace,
				logger);

			if (accessContext is null)
			{
				requestTrace.LogStage(
					logger,
					nameof(LogStageParts.error_path),
					nameof(LogStageParts.reached));

				return Unauthorized(new
				{
					api = Globals.apiName,
					phase = Globals.projectPhase,
					endpoint = $"{Globals.systemsEndpointRoot}/{systemId}/{Globals.customFieldsEndpointSegment}",
					canWrite = false,
					systemId,
					error = Globals.cantResolveAccess
				});
			}

			if (!AccessContextHelper.IsAuthorizedForCurrentSystem(accessContext)
			    || accessContext.CurrentSystem is not { } currentSystem
			    || currentSystem.SystemId != systemId)
			{
				requestTrace.LogStage(
					logger,
					nameof(LogStageParts.error_path),
					nameof(LogStageParts.reached));

				return Forbid();
			}

			var dataAccessStopwatch = Stopwatch.StartNew();

			requestTrace.LogStage(
				logger,
				nameof(LogStageParts.data_access),
				nameof(LogStageParts.started));

			List<CustomField> customFields;
			
			try
			{
				customFields = await ReadCustomFieldsAsync(
					connection,
					accessContext.CurrentAccount.AccountId);

				dataAccessStopwatch.Stop();

				requestTrace.LogStage(
					logger,
					nameof(LogStageParts.data_access),
					nameof(LogStageParts.completed),
					dataAccessStopwatch.Elapsed);
			}
			catch
			{
				dataAccessStopwatch.Stop();

				requestTrace.LogStage(
					logger,
					nameof(LogStageParts.data_access),
					nameof(LogStageParts.failed),
					dataAccessStopwatch.Elapsed);

				requestTrace.LogStage(
					logger,
					nameof(LogStageParts.error_path),
					nameof(LogStageParts.reached));

				throw;
			}

			return Ok(new
			{
				api = Globals.apiName,
				phase = Globals.projectPhase,
				endpoint = $"{Globals.systemsEndpointRoot}/{systemId}/{Globals.customFieldsEndpointSegment}",
				canWrite = false,
				systemId = currentSystem.SystemId,
				count = customFields.Count,
				customFields
			});
		}
		catch
		{
			requestTrace.LogStage(
				logger,
				nameof(LogStageParts.error_path),
				nameof(LogStageParts.reached));

			return Problem(
				title: Globals.requestFailed,
				detail: Globals.currConfiguredAccount,
				statusCode: StatusCodes.Status500InternalServerError);
		}
	}

	/// <summary>
	/// Reads the authorized account's custom fields using the current storage model.
	/// </summary>
	private static async Task<List<CustomField>> ReadCustomFieldsAsync(SqlConnection connection, Guid accountId)
	{
		await using var command = CreateCommand(connection, accountId);
		await using var reader = await command.ExecuteReaderAsync();
		return await ReadRowsAsync(reader);
	}

	internal static SqlCommand CreateCommand(SqlConnection connection, Guid accountId)
	{
		const string sql = """
		                   SELECT
		                       CustomFieldId,
		                       FieldName,
		                       Description,
		                       CustomFieldTypeCode,
		                       [Rank],
		                       ObjectId,
		                       ObjectType,
		                       CreatedAtUtc,
		                       UpdatedAtUtc
		                   FROM dbo.pb_custom_fields
		                   WHERE AccountId = @AccountId
		                   ORDER BY CASE WHEN [Rank] IS NULL THEN 1 ELSE 0 END,
		                       [Rank], FieldName COLLATE Latin1_General_100_BIN2, CustomFieldId;
		                   """;

		var command = new SqlCommand(sql, connection);
		command.Parameters.Add("@AccountId", System.Data.SqlDbType.UniqueIdentifier).Value = accountId;
		return command;
	}

	internal static async Task<List<CustomField>> ReadRowsAsync(DbDataReader reader)
	{
		var customFields = new List<CustomField>();
		var id = reader.GetOrdinal("CustomFieldId");
		var name = reader.GetOrdinal("FieldName");
		var description = reader.GetOrdinal("Description");
		var type = reader.GetOrdinal("CustomFieldTypeCode");
		var rank = reader.GetOrdinal("Rank");
		var objectId = reader.GetOrdinal("ObjectId");
		var objectType = reader.GetOrdinal("ObjectType");
		var createdAt = reader.GetOrdinal("CreatedAtUtc");
		var updatedAt = reader.GetOrdinal("UpdatedAtUtc");

		while (await reader.ReadAsync())
		{
			customFields.Add(new CustomField(
				reader.GetGuid(id),
				reader.GetString(name),
				reader.IsDBNull(description) ? null : reader.GetString(description),
				reader.IsDBNull(type) ? null : reader.GetByte(type),
				reader.IsDBNull(rank) ? null : reader.GetInt32(rank),
				reader.IsDBNull(objectId) ? null : reader.GetGuid(objectId),
				reader.IsDBNull(objectType) ? null : reader.GetString(objectType),
				reader.GetDateTime(createdAt),
				reader.IsDBNull(updatedAt) ? null : reader.GetDateTime(updatedAt)));
		}

		return customFields;
	}

	internal sealed record CustomField(
		Guid CustomFieldId,
		string FieldName,
		string? Description,
		byte? CustomFieldTypeCode,
		int? Rank,
		Guid? ObjectId,
		string? ObjectType,
		DateTime CreatedAtUtc,
		DateTime? UpdatedAtUtc);
}
