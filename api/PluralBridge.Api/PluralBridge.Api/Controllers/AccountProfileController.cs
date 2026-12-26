// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using System.Security.Claims;
using System.Text.Json;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

/// <summary>
/// Reads and saves the signed-in account's personal profile.
/// The stored procedures implement account authorization and persistence.
/// </summary>
[ApiController]
[Authorize]
[Route("api/me/profile")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class AccountProfileController(
    IConfiguration configuration,
    ILogger<AccountProfileController> logger) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(CancellationToken cancellationToken)
    {
        if (!TryGetAccountId(out var accountId))
            return Unauthorized(new { error = "The signed-in account is unavailable." });

        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            return StatusCode(500, new { error = "Account profile is unavailable." });

        try
        {
            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(cancellationToken);
            var profile = await ReadAsync(connection, null, accountId, cancellationToken);
            if (profile is null)
                return Unauthorized(new { error = "The signed-in account is unavailable." });

            return Ok(profile);
        }
        catch (SqlException exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogError("Account profile read failed with SQL error {Number}.", exception.Number);
            return StatusCode(500, new { error = "The account profile could not be loaded." });
        }
    }

    [HttpPut]
    [Consumes("application/json")]
    [RequestSizeLimit(4 * 1024 * 1024)]
    public async Task<IActionResult> Save(
        [FromBody] AccountProfileSaveRequest? request,
        CancellationToken cancellationToken)
    {
        if (!TryGetAccountId(out var accountId))
            return Unauthorized(new { error = "The signed-in account is unavailable." });

        if (!TryPrepare(request, out var prepared, out var error) || prepared is null)
            return BadRequest(new { error });

        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            return StatusCode(500, new { error = "Account profile is unavailable." });

        try
        {
            await using var connection = new SqlConnection(connectionString);
            await connection.OpenAsync(cancellationToken);
            // The procedure joins an existing transaction. Read the persisted
            // profile before committing so Save returns a consistent snapshot.
            await using var transaction =
                (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);

            await using (var command = new SqlCommand("dbo.pb_save_account_profile", connection, transaction)
            {
                CommandType = CommandType.StoredProcedure
            })
            {
                command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;
                command.Parameters.Add("@SetDisplayName", SqlDbType.Bit).Value = prepared.SetDisplayName;
                command.Parameters.Add("@DisplayName", SqlDbType.NVarChar, -1).Value =
                    (object?)prepared.DisplayName ?? DBNull.Value;
                command.Parameters.Add("@SetPronouns", SqlDbType.Bit).Value = prepared.SetPronouns;
                command.Parameters.Add("@Pronouns", SqlDbType.NVarChar, -1).Value =
                    (object?)prepared.Pronouns ?? DBNull.Value;
                command.Parameters.Add("@SetDescription", SqlDbType.Bit).Value = prepared.SetDescription;
                command.Parameters.Add("@Description", SqlDbType.NVarChar, -1).Value =
                    (object?)prepared.Description ?? DBNull.Value;
                command.Parameters.Add("@ReplaceAvatar", SqlDbType.Bit).Value = prepared.Avatar is not null;
                command.Parameters.Add("@AvatarContentType", SqlDbType.NVarChar, -1).Value =
                    (object?)prepared.Avatar?.ContentType ?? DBNull.Value;
                command.Parameters.Add("@AvatarWidth", SqlDbType.Int).Value =
                    (object?)prepared.Avatar?.Width ?? DBNull.Value;
                command.Parameters.Add("@AvatarHeight", SqlDbType.Int).Value =
                    (object?)prepared.Avatar?.Height ?? DBNull.Value;
                command.Parameters.Add("@AvatarImageBytes", SqlDbType.VarBinary, -1).Value =
                    (object?)prepared.Avatar?.Bytes ?? DBNull.Value;
                prepared.Preferences.AddParameters(command);

                await command.ExecuteNonQueryAsync(cancellationToken);
            }

            var profile = await ReadAsync(connection, transaction, accountId, cancellationToken);
            if (profile is null)
                return Unauthorized(new { error = "The signed-in account is unavailable." });

            try
            {
                await transaction.CommitAsync(cancellationToken);
            }
            catch (Exception) when (!cancellationToken.IsCancellationRequested)
            {
                return Conflict(new { error = "The profile save could not be confirmed. Reload before retrying." });
            }

            return Ok(profile);
        }
        catch (SqlException exception) when (!cancellationToken.IsCancellationRequested)
        {
            if (exception.Number is >= 51901 and <= 51904)
                return BadRequest(new { error = "The submitted account profile was invalid." });

            if (exception.Number == 51905)
                return Unauthorized(new { error = "The signed-in account is unavailable." });

            logger.LogError("Account profile save failed with SQL error {Number}.", exception.Number);
            return StatusCode(500, new { error = "The account profile could not be saved." });
        }
    }

    private bool TryGetAccountId(out Guid accountId) =>
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out accountId)
        && accountId != Guid.Empty;

    private static async Task<AccountProfileResponse?> ReadAsync(
        SqlConnection connection,
        SqlTransaction? transaction,
        Guid accountId,
        CancellationToken cancellationToken)
    {
        await using var command = new SqlCommand("dbo.pb_read_account_profile", connection, transaction)
        {
            CommandType = CommandType.StoredProcedure
        };
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;

        await using var reader = await command.ExecuteReaderAsync(CommandBehavior.SingleRow, cancellationToken);
        if (!await reader.ReadAsync(cancellationToken))
            return null;

        string? Text(string name)
        {
            var ordinal = reader.GetOrdinal(name);
            return reader.IsDBNull(ordinal) ? null : reader.GetString(ordinal);
        }

        int? Number(string name)
        {
            var ordinal = reader.GetOrdinal(name);
            return reader.IsDBNull(ordinal) ? null : reader.GetInt32(ordinal);
        }

        var avatarBytesOrdinal = reader.GetOrdinal("AvatarImageBytes");
        var avatarUpdatedOrdinal = reader.GetOrdinal("AvatarUpdatedAtUtc");

        return new AccountProfileResponse(
            reader.GetGuid(reader.GetOrdinal("AccountId")),
            Text("DisplayName"),
            reader.GetString(reader.GetOrdinal("Email")),
            new AccountProfileStatus(
                reader.GetInt32(reader.GetOrdinal("AccountStatusId")),
                reader.GetString(reader.GetOrdinal("StatusName")),
                reader.GetBoolean(reader.GetOrdinal("IsActive"))),
            Text("Pronouns"),
            Text("Description"),
            reader.GetBoolean(reader.GetOrdinal("HasAvatar")),
            Text("AvatarContentType"),
            Number("AvatarWidth"),
            Number("AvatarHeight"),
            Number("AvatarByteSize"),
            reader.IsDBNull(avatarUpdatedOrdinal)
                ? null
                : DateTime.SpecifyKind(reader.GetDateTime(avatarUpdatedOrdinal), DateTimeKind.Utc),
            reader.IsDBNull(avatarBytesOrdinal)
                ? null
                : Convert.ToBase64String(reader.GetFieldValue<byte[]>(avatarBytesOrdinal)),
            reader.GetBoolean(reader.GetOrdinal("IsEmailVerified")),
            reader.GetString(reader.GetOrdinal("LanguageCode")),
            reader.GetString(reader.GetOrdinal("Appearance")),
            reader.GetString(reader.GetOrdinal("TimeZoneId")),
            reader.GetBoolean(reader.GetOrdinal("ShowArchivedMembers")));
    }

    /// <summary>
    /// Omitted JSON fields preserve stored values; explicitly null/blank
    /// pronouns or description clear their fields. Display name is required
    /// if submitted, consistent with the existing account identity readers.
    /// </summary>
    private static bool TryPrepare(
        AccountProfileSaveRequest? request,
        out PreparedProfile? prepared,
        out string? error)
    {
        prepared = null;
        error = null;
        if (request is null)
        {
            error = "An account profile is required.";
            return false;
        }

        if (!TryReadText(request.DisplayName, 255, "Display name",
                out var setDisplayName, out var displayName, out error)
            || !TryReadText(request.Pronouns, 510, "Pronouns",
                out var setPronouns, out var pronouns, out error)
            || !TryReadText(request.Description, null, "Description",
                out var setDescription, out var description, out error))
            return false;

        if (setDisplayName && displayName is null)
        {
            error = "Display name is required.";
            return false;
        }

        // Reuse the existing signature, byte length and header-dimension
        // validator without invoking the member persistence path.
        var avatarInput = new AnchorMemberProfileSaveRequest
        {
            AvatarContentType = request.AvatarContentType,
            AvatarImageBase64 = request.AvatarImageBase64
        };
        if (!AnchorMemberProfileSave.TryPrepareAvatar(avatarInput, out var avatar, out var removeAvatar, out error))
            return false;

        if (removeAvatar)
        {
            error = "Avatar removal is not supported by Account Profile Save.";
            return false;
        }

        if (!AccountProfilePreferenceChanges.TryPrepare(request, out var preferences, out error) || preferences is null)
            return false;

        if (!setDisplayName && !setPronouns && !setDescription && avatar is null && !preferences.HasChanges)
        {
            error = "No profile changes were submitted.";
            return false;
        }

        prepared = new PreparedProfile(
            setDisplayName, displayName, setPronouns, pronouns,
            setDescription, description, avatar, preferences);
        return true;
    }

    private static bool TryReadText(
        JsonElement value, int? maxLength, string label,
        out bool set, out string? text, out string? error)
    {
        set = value.ValueKind != JsonValueKind.Undefined;
        text = null;
        error = null;

        if (!set || value.ValueKind == JsonValueKind.Null)
            return true;

        if (value.ValueKind != JsonValueKind.String)
        {
            error = label + " must be text or null.";
            return false;
        }

        text = value.GetString()?.Trim();
        if (string.IsNullOrEmpty(text))
            text = null;

        if (maxLength.HasValue && text is not null && text.Length > maxLength.Value)
        {
            error = label + " exceeds " + maxLength.Value + " characters.";
            return false;
        }

        return true;
    }

    private sealed record PreparedProfile(
        bool SetDisplayName,
        string? DisplayName,
        bool SetPronouns,
        string? Pronouns,
        bool SetDescription,
        string? Description,
        AnchorMemberProfileSave.PreparedAvatar? Avatar,
        AccountProfilePreferenceChanges Preferences);
}

/// <summary>Only editable profile fields are accepted; account identity comes from the session.</summary>
public sealed class AccountProfileSaveRequest
{
    public JsonElement DisplayName { get; init; }
    public JsonElement Pronouns { get; init; }
    public JsonElement Description { get; init; }
    public JsonElement AvatarContentType { get; init; }
    public JsonElement AvatarImageBase64 { get; init; }
    public JsonElement LanguageCode { get; init; }
    public JsonElement Appearance { get; init; }
    public JsonElement TimeZoneId { get; init; }
    public JsonElement ShowArchivedMembers { get; init; }
}

public sealed record AccountProfileStatus(int AccountStatusId, string StatusName, bool IsActive);

public sealed record AccountProfileResponse(
    Guid AccountId,
    string? DisplayName,
    string Email,
    AccountProfileStatus AccountStatus,
    string? Pronouns,
    string? Description,
    bool HasAvatar,
    string? AvatarContentType,
    int? AvatarWidth,
    int? AvatarHeight,
    int? AvatarByteSize,
    DateTime? AvatarUpdatedAtUtc,
    string? AvatarImageBase64,
    bool IsEmailVerified,
    string LanguageCode,
    string Appearance,
    string TimeZoneId,
    bool ShowArchivedMembers);
