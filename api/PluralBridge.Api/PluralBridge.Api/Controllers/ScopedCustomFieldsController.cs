// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using System.Data.Common;
using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

public sealed record ScopedCustomField(
    Guid CustomFieldId, byte CustomFieldTypeCode, string FieldName,
    string? Description, int? Rank, Guid? AccountId, Guid? ObjectId, string? ObjectType);

public sealed record ScopedCustomFieldsResponse(
    int Count, IReadOnlyList<ScopedCustomField> CustomFields);

/// <summary>Reads global and selected object definitions for the authenticated account.</summary>
[ApiController]
[Authorize]
[Route("api/me/custom-fields")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class ScopedCustomFieldsController : ControllerBase
{
    private readonly Func<Guid, byte, Guid?, string?, CancellationToken, Task<IReadOnlyList<ScopedCustomField>>> read;
    private readonly ILogger<ScopedCustomFieldsController> logger;

    public ScopedCustomFieldsController(IConfiguration configuration, ILogger<ScopedCustomFieldsController> logger)
        : this((account, type, id, objectType, token) =>
            ScopedCustomFieldReader.ReadAsync(configuration, account, type, id, objectType, token), logger)
    {
    }

    internal ScopedCustomFieldsController(
        Func<Guid, byte, Guid?, string?, CancellationToken, Task<IReadOnlyList<ScopedCustomField>>> read,
        ILogger<ScopedCustomFieldsController> logger)
    {
        this.read = read;
        this.logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> Get(
        [FromQuery] int? customFieldTypeCode,
        [FromQuery] Guid? objectId,
        [FromQuery] string? objectType,
        CancellationToken cancellationToken)
    {
        if (User.Identity?.IsAuthenticated != true
            || !Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var accountId)
            || accountId == Guid.Empty)
            return Unauthorized(new { error = "The signed-in account is unavailable." });

        if (customFieldTypeCode is null or < 1 or > 7)
            return BadRequest(new { error = "A field type from 1 through 7 is required." });

        var normalizedType = objectType?.Trim().ToLowerInvariant();
        if (objectId.HasValue != (normalizedType is not null)
            || objectId == Guid.Empty
            || (normalizedType is not null && normalizedType is not ("member" or "system" or "group" or "place")))
            return BadRequest(new { error = "Supply a valid object ID and object type together, or omit both." });

        try
        {
            var rows = await read(accountId, (byte)customFieldTypeCode.Value, objectId, normalizedType, cancellationToken);
            // Enforce the same scope contract at the response boundary.
            foreach (var row in rows)
            {
                var global = row.AccountId is null && row.ObjectId is null && row.ObjectType is null;
                var scoped = objectId.HasValue && row.AccountId == accountId
                    && row.ObjectId == objectId && string.Equals(row.ObjectType, normalizedType, StringComparison.OrdinalIgnoreCase);
                if (row.CustomFieldTypeCode != customFieldTypeCode.Value || (!global && !scoped))
                {
                    logger.LogWarning("Custom field read returned a definition outside the requested scope.");
                    return StatusCode(500, new { error = "Custom field definitions could not be loaded." });
                }
            }

            return Ok(new ScopedCustomFieldsResponse(rows.Count, rows));
        }
        catch (OperationCanceledException) { throw; }
        catch (SqlException exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning("Custom field read failed with SQL error {Number}.", exception.Number);
            return StatusCode(500, new { error = "Custom field definitions could not be loaded." });
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning("Custom field read failed ({FailureType}).", exception.GetType().Name);
            return StatusCode(500, new { error = "Custom field definitions could not be loaded." });
        }
    }
}

internal static class ScopedCustomFieldReader
{
    internal static async Task<IReadOnlyList<ScopedCustomField>> ReadAsync(
        IConfiguration configuration, Guid accountId, byte type, Guid? objectId, string? objectType,
        CancellationToken cancellationToken)
    {
        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new InvalidOperationException("The database connection is unavailable.");

        await using var connection = new SqlConnection(connectionString);
        await connection.OpenAsync(cancellationToken);
        await using var command = CreateCommand(connection, accountId, type, objectId, objectType);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        return await ReadRowsAsync(reader, cancellationToken);
    }

    internal static SqlCommand CreateCommand(SqlConnection connection, Guid accountId, byte type,
        Guid? objectId, string? objectType)
    {
        var command = new SqlCommand("dbo.pb_read_custom_fields", connection)
        {
            CommandType = CommandType.StoredProcedure
        };
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;
        command.Parameters.Add("@CustomFieldTypeCode", SqlDbType.TinyInt).Value = type;
        command.Parameters.Add("@ObjectId", SqlDbType.UniqueIdentifier).Value = (object?)objectId ?? DBNull.Value;
        command.Parameters.Add("@ObjectType", SqlDbType.NVarChar, 64).Value = (object?)objectType ?? DBNull.Value;
        return command;
    }

    internal static async Task<IReadOnlyList<ScopedCustomField>> ReadRowsAsync(
        DbDataReader reader, CancellationToken cancellationToken)
    {
        var id = reader.GetOrdinal("CustomFieldId");
        var type = reader.GetOrdinal("CustomFieldTypeCode");
        var name = reader.GetOrdinal("FieldName");
        var description = reader.GetOrdinal("Description");
        var rank = reader.GetOrdinal("Rank");
        var account = reader.GetOrdinal("AccountId");
        var objectId = reader.GetOrdinal("ObjectId");
        var objectType = reader.GetOrdinal("ObjectType");

        var rows = new List<ScopedCustomField>();
        while (await reader.ReadAsync(cancellationToken))
            rows.Add(new ScopedCustomField(
                reader.GetGuid(id), reader.GetByte(type), reader.GetString(name),
                reader.IsDBNull(description) ? null : reader.GetString(description),
                reader.IsDBNull(rank) ? null : reader.GetInt32(rank),
                reader.IsDBNull(account) ? null : reader.GetGuid(account),
                reader.IsDBNull(objectId) ? null : reader.GetGuid(objectId),
                reader.IsDBNull(objectType) ? null : reader.GetString(objectType)));
        return rows;
    }
}
