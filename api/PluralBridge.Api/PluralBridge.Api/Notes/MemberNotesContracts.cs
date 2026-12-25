// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text.Json;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Notes;

/// <summary>Access context for a member-owned note; it is never stored on the note.</summary>
public sealed record MemberNotesAnchor(string AnchorObjectType, Guid AnchorObjectId, string AnchorName, string Branch);
public sealed record MemberNoteSaveRequest(string? AnchorObjectType, Guid AnchorObjectId, string? AnchorName, string? Branch,
    string? Title, string? Body, string? ExpectedRevision);
public sealed record MemberNoteDeleteRequest(string? AnchorObjectType, Guid AnchorObjectId, string? AnchorName, string? Branch,
    string? ExpectedRevision);
public sealed record MemberNote(Guid Id, string Title, string? Body, bool? SupportsMarkdown, bool? IsArchived,
    DateTime CreatedAtUtc, DateTime? UpdatedAtUtc)
{
    // Includes content and flags, so two edits within the same millisecond still conflict.
    public string Revision => Convert.ToHexString(SHA256.HashData(JsonSerializer.SerializeToUtf8Bytes(
        new object?[] { Id, Title, Body, SupportsMarkdown, IsArchived, CreatedAtUtc, UpdatedAtUtc })));
}
public sealed class MemberNotesException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}
public interface IMemberNotesGateway
{
    Task<IReadOnlyList<MemberNote>> ReadAsync(ClaimsPrincipal user, Guid memberId, MemberNotesAnchor anchor, CancellationToken cancellationToken);
    Task<MemberNote> SaveAsync(ClaimsPrincipal user, Guid memberId, Guid? noteId, MemberNotesAnchor anchor,
        string title, string body, string? expectedRevision, CancellationToken cancellationToken);
    Task DeleteAsync(ClaimsPrincipal user, Guid memberId, Guid noteId, MemberNotesAnchor anchor,
        string expectedRevision, CancellationToken cancellationToken);
}
internal static class MemberNotesValidation
{
    internal static bool TryAnchor(string? type, Guid id, string? name, string? branch, out MemberNotesAnchor? anchor, out string? error)
    {
        anchor = null;
        error = null;
        if (type is not ("system" or "group" or "place") || id == Guid.Empty || string.IsNullOrWhiteSpace(name) || name.Length > 510
            || !AnchorWriteAuthorization.TryReadBranch(branch, type, id, out _))
        {
            error = "A valid selected anchor and branch are required for member notes.";
            return false;
        }
        anchor = new(type, id, name, branch!);
        return true;
    }
    internal static string? DeleteError(MemberNoteDeleteRequest? request)
    {
        if (request is null) return "A note deletion request is required.";
        if (request.ExpectedRevision?.Length != 64 || !request.ExpectedRevision.All(Uri.IsHexDigit))
            return "The saved note revision is required. Reload the note before deleting.";
        return null;
    }
    internal static string? SaveError(MemberNoteSaveRequest? request, Guid? noteId)
    {
        if (request is null) return "A note is required.";
        if (string.IsNullOrWhiteSpace(request.Title)) return "Add a title.";
        if (request.Title.Trim().Length > 510) return "The title must be 510 characters or fewer.";
        if (string.IsNullOrWhiteSpace(request.Body)) return "Add a note.";
        if (noteId.HasValue && (request.ExpectedRevision?.Length != 64 || !request.ExpectedRevision.All(Uri.IsHexDigit)))
            return "The saved note revision is required. Reload the note before editing.";
        return null;
    }
}
