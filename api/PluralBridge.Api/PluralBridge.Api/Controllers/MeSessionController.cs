// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

/// <summary>Read-only information for the authenticated account's Session screen.</summary>
[ApiController]
[Authorize]
[Route("api/me/session")]
public sealed class MeSessionController(IConfiguration configuration, ILogger<MeSessionController> logger) : ControllerBase
{
    private static readonly string[] CountNames =
    [
        "systems", "groups", "places", "members", "privacyBuckets", "customFields",
        "frontHistory", "importBatches", "sourceRecords", "sourceIdMappings", "sourceSystems"
    ];

    [HttpGet]
    [ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            return Problem(title: Globals.missingConnectionString, detail: Globals.missingConnStringDetail,
                statusCode: StatusCodes.Status500InternalServerError);

        try
        {
            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(cancellationToken);

            var currentAccount = await AccessContextHelper.ResolveCurrentAccountAsync(connection, User, cancellationToken);
            if (currentAccount is null)
                return Unauthorized();

            await using var command = new SqlCommand("dbo.pb_read_session_counts", connection)
            {
                CommandType = CommandType.StoredProcedure
            };
            command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = currentAccount.AccountId;

            var counts = new Dictionary<string, long>(CountNames.Length);
            await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
            {
                if (!await reader.ReadAsync(cancellationToken))
                    throw new InvalidOperationException("The Session count procedure returned no row.");

                foreach (var name in CountNames)
                    counts.Add(name, reader.GetInt64(reader.GetOrdinal(name)));

                if (await reader.ReadAsync(cancellationToken))
                    throw new InvalidOperationException("The Session count procedure returned multiple rows.");
            }

            return Ok(new
            {
                api = Globals.apiName,
                database = connection.Database,
                currentAccount,
                counts
            });
        }
        catch (OperationCanceledException) when (cancellationToken.IsCancellationRequested)
        {
            throw;
        }
        catch (Exception exception)
        {
            logger.LogError(exception, "Session information could not be read.");
            return Problem(title: Globals.requestFailed, detail: "Session information could not be read.",
                statusCode: StatusCodes.Status500InternalServerError);
        }
    }
}
