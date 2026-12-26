// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Text.Json;
using System.Text.RegularExpressions;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

internal sealed record AccountProfilePreferenceChanges(
    bool SetLanguageCode, string? LanguageCode,
    bool SetAppearance, string? Appearance,
    bool SetTimeZoneId, string? TimeZoneId,
    bool SetShowArchivedMembers, bool? ShowArchivedMembers)
{
    internal bool HasChanges => SetLanguageCode || SetAppearance || SetTimeZoneId || SetShowArchivedMembers;

    internal static bool TryPrepare(AccountProfileSaveRequest request,
        out AccountProfilePreferenceChanges? changes, out string? error)
    {
        changes = null;
        if (!TryOptionalText(request.LanguageCode, 35, "Language code", out var language, out error)
            || !TryOptionalText(request.Appearance, 10, "Appearance", out var appearance, out error)
            || !TryOptionalText(request.TimeZoneId, 128, "Time zone", out var timeZone, out error))
            return false;

        if (language is not null && !Regex.IsMatch(language, @"\A[A-Za-z]{2,8}(?:-[A-Za-z0-9]{1,8})*\z"))
        {
            error = "Language code must be a valid language tag.";
            return false;
        }
        if (appearance is not null && appearance is not ("light" or "dark" or "system"))
        {
            error = "Appearance must be light, dark, or system.";
            return false;
        }
        if (timeZone is not null && (!Regex.IsMatch(timeZone, @"\A[A-Za-z0-9_+/-]+\z")
            || (timeZone != "UTC" && !TimeZoneInfo.TryConvertIanaIdToWindowsId(timeZone, out _))
            || !TimeZoneInfo.TryFindSystemTimeZoneById(timeZone, out _)))
        {
            error = "Time zone must be UTC or a recognized IANA time zone identifier.";
            return false;
        }

        bool? showArchived = null;
        if (request.ShowArchivedMembers.ValueKind != JsonValueKind.Undefined)
        {
            if (request.ShowArchivedMembers.ValueKind is not (JsonValueKind.True or JsonValueKind.False))
            {
                error = "Archived member visibility must be a boolean.";
                return false;
            }
            showArchived = request.ShowArchivedMembers.GetBoolean();
        }

        changes = new AccountProfilePreferenceChanges(language is not null, language,
            appearance is not null, appearance, timeZone is not null, timeZone, showArchived.HasValue, showArchived);
        error = null;
        return true;
    }

    private static bool TryOptionalText(JsonElement value, int maxLength, string label,
        out string? text, out string? error)
    {
        text = null;
        error = null;
        if (value.ValueKind == JsonValueKind.Undefined) return true;
        if (value.ValueKind != JsonValueKind.String || value.GetString() is not { } submitted
            || string.IsNullOrWhiteSpace(submitted) || submitted.Length > maxLength || submitted != submitted.Trim())
        {
            error = label + " must be nonempty text within its length limit.";
            return false;
        }
        text = submitted;
        return true;
    }

    internal void AddParameters(SqlCommand command)
    {
        command.Parameters.Add("@SetLanguageCode", SqlDbType.Bit).Value = SetLanguageCode;
        command.Parameters.Add("@LanguageCode", SqlDbType.NVarChar, -1).Value = (object?)LanguageCode ?? DBNull.Value;
        command.Parameters.Add("@SetAppearance", SqlDbType.Bit).Value = SetAppearance;
        command.Parameters.Add("@Appearance", SqlDbType.NVarChar, -1).Value = (object?)Appearance ?? DBNull.Value;
        command.Parameters.Add("@SetTimeZoneId", SqlDbType.Bit).Value = SetTimeZoneId;
        command.Parameters.Add("@TimeZoneId", SqlDbType.NVarChar, -1).Value = (object?)TimeZoneId ?? DBNull.Value;
        command.Parameters.Add("@SetShowArchivedMembers", SqlDbType.Bit).Value = SetShowArchivedMembers;
        command.Parameters.Add("@ShowArchivedMembers", SqlDbType.Bit).Value = (object?)ShowArchivedMembers ?? DBNull.Value;
    }
}
