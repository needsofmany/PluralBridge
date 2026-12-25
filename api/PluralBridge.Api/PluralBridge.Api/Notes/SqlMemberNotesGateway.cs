// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Notes;

/// <summary>Uses the installed Member/Notes tables; no schema or stored-procedure changes.</summary>
public sealed class SqlMemberNotesGateway(IConfiguration configuration) : IMemberNotesGateway
{
    private async Task<SqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString)) throw new MemberNotesException(500, "The database connection is not configured.");
        var connection = new SqlConnection(connectionString);
        try { await connection.OpenAsync(cancellationToken); return connection; }
        catch { await connection.DisposeAsync(); throw; }
    }
    private static async Task<AccessContextHelper.Account> AccountAsync(SqlConnection connection, ClaimsPrincipal user)
        => await AccessContextHelper.ResolveCurrentAccountAsync(connection, user)
            ?? throw new MemberNotesException(401, "The signed-in account could not be resolved.");

    public async Task<IReadOnlyList<MemberNote>> ReadAsync(ClaimsPrincipal user, Guid memberId, MemberNotesAnchor anchor, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        var account = await AccountAsync(connection, user);
        var bundle = await AnchorMemberProfileReader.ExecuteAsync(connection, account.Email, anchor.AnchorObjectType,
            anchor.AnchorName, anchor.Branch, cancellationToken);
        if (!CanRead(bundle, memberId, anchor)) throw new MemberNotesException(403, "You do not have access to this member's notes on the selected branch.");
        const string sql = """
            SELECT n.NoteId, n.Title, n.Body, n.SupportsMarkdown, n.IsArchived, n.CreatedAtUtc, n.UpdatedAtUtc
            FROM dbo.pb_member_notes AS mn
            INNER JOIN dbo.pb_notes AS n ON n.NoteId = mn.NoteId
            WHERE mn.MemberId = @MemberId
            ORDER BY n.CreatedAtUtc, n.NoteId;
            """;
        await using var command = new SqlCommand(sql, connection);
        command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var notes = new List<MemberNote>();
        while (await reader.ReadAsync(cancellationToken)) notes.Add(ReadNote(reader));
        return notes;
    }
    internal static bool CanRead(AnchorProfileBundle bundle, Guid memberId, MemberNotesAnchor anchor)
        => bundle.BranchValid && bundle.BranchAnchors.Any(item => item.ObjectType == anchor.AnchorObjectType && item.ObjectId == anchor.AnchorObjectId)
            && bundle.Profiles.Any(item => item.MemberId == memberId);

    public async Task<MemberNote> SaveAsync(ClaimsPrincipal user, Guid memberId, Guid? noteId, MemberNotesAnchor anchor,
        string title, string body, string? expectedRevision, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        var account = await AccountAsync(connection, user);
        await AnchorMemberProfileSave.CreateGraphTablesAsync(connection, cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
        // Disposing an uncommitted SqlTransaction rolls it back, including the note/member link.
        await AnchorMemberProfileSave.RequireMemberWriteAsync(connection, transaction, account.AccountId, memberId,
            anchor.AnchorObjectType, anchor.AnchorObjectId, anchor.Branch, cancellationToken);
        if (noteId.HasValue)
            await RequireCurrentRevisionAsync(connection, transaction, memberId, noteId.Value, expectedRevision,
                "Another edit changed this note. Your draft has been kept; cancel editing and reopen the member to load the latest version.", cancellationToken);
        const string createSql = """
            DECLARE @Created TABLE (NoteId uniqueidentifier);
            INSERT dbo.pb_notes (Title, Body, SupportsMarkdown, IsArchived)
                OUTPUT inserted.NoteId INTO @Created VALUES (@Title, @Body, 1, 0);
            DECLARE @NewNoteId uniqueidentifier = (SELECT NoteId FROM @Created);
            INSERT dbo.pb_member_notes (MemberId, NoteId) VALUES (@MemberId, @NewNoteId);
            SELECT NoteId, Title, Body, SupportsMarkdown, IsArchived, CreatedAtUtc, UpdatedAtUtc FROM dbo.pb_notes WHERE NoteId = @NewNoteId;
            """;
        const string updateSql = """
            UPDATE dbo.pb_notes SET Title = @Title, Body = @Body, SupportsMarkdown = 1, UpdatedAtUtc = SYSUTCDATETIME()
            OUTPUT inserted.NoteId, inserted.Title, inserted.Body, inserted.SupportsMarkdown, inserted.IsArchived, inserted.CreatedAtUtc, inserted.UpdatedAtUtc
            WHERE NoteId = @NoteId;
            """;
        await using var command = new SqlCommand(noteId.HasValue ? updateSql : createSql, connection, transaction);
        command.Parameters.Add("@Title", SqlDbType.NVarChar, 510).Value = title;
        command.Parameters.Add("@Body", SqlDbType.NVarChar, -1).Value = body;
        if (noteId.HasValue) command.Parameters.Add("@NoteId", SqlDbType.UniqueIdentifier).Value = noteId.Value;
        else command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
        MemberNote saved;
        await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
        {
            if (!await reader.ReadAsync(cancellationToken)) throw new InvalidOperationException("The note save returned no row.");
            saved = ReadNote(reader);
        }
        await transaction.CommitAsync(cancellationToken);
        return saved;
    }
    public async Task DeleteAsync(ClaimsPrincipal user, Guid memberId, Guid noteId, MemberNotesAnchor anchor,
        string expectedRevision, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        var account = await AccountAsync(connection, user);
        await AnchorMemberProfileSave.CreateGraphTablesAsync(connection, cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
        await AnchorMemberProfileSave.RequireMemberWriteAsync(connection, transaction, account.AccountId, memberId,
            anchor.AnchorObjectType, anchor.AnchorObjectId, anchor.Branch, cancellationToken);
        await RequireCurrentRevisionAsync(connection, transaction, memberId, noteId, expectedRevision,
            "Another edit changed this note. Reload the note before deleting.", cancellationToken);
        const string sql = """
            DELETE FROM dbo.pb_member_notes
            WHERE NoteId = @NoteId AND MemberId = @MemberId;

            DELETE FROM dbo.pb_notes
            WHERE NoteId = @NoteId
              AND NOT EXISTS
              (
                  SELECT 1 FROM dbo.pb_member_notes WITH (UPDLOCK, HOLDLOCK)
                  WHERE NoteId = @NoteId
              );
            """;
        await using var command = new SqlCommand(sql, connection, transaction);
        command.Parameters.Add("@NoteId", SqlDbType.UniqueIdentifier).Value = noteId;
        command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
        await command.ExecuteNonQueryAsync(cancellationToken);
        await transaction.CommitAsync(cancellationToken);
    }

    // Both update and delete lock the owned note and check the revision inside the authorized transaction.
    private static async Task RequireCurrentRevisionAsync(SqlConnection connection, SqlTransaction transaction, Guid memberId,
        Guid noteId, string? expectedRevision, string conflictMessage, CancellationToken cancellationToken)
    {
        const string sql = """
            SELECT n.NoteId, n.Title, n.Body, n.SupportsMarkdown, n.IsArchived, n.CreatedAtUtc, n.UpdatedAtUtc
            FROM dbo.pb_notes AS n WITH (UPDLOCK, HOLDLOCK)
            INNER JOIN dbo.pb_member_notes AS mn WITH (UPDLOCK, HOLDLOCK) ON mn.NoteId = n.NoteId
            WHERE n.NoteId = @NoteId AND mn.MemberId = @MemberId;
            """;
        await using var command = new SqlCommand(sql, connection, transaction);
        command.Parameters.Add("@NoteId", SqlDbType.UniqueIdentifier).Value = noteId;
        command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        if (!await reader.ReadAsync(cancellationToken)) throw new MemberNotesException(404, "The note was not found for this member.");
        if (!string.Equals(ReadNote(reader).Revision, expectedRevision, StringComparison.OrdinalIgnoreCase))
            throw new MemberNotesException(409, conflictMessage);
    }

    private static MemberNote ReadNote(SqlDataReader reader) => new(reader.GetGuid(0), reader.GetString(1),
        reader.IsDBNull(2) ? null : reader.GetString(2), reader.IsDBNull(3) ? null : reader.GetBoolean(3),
        reader.IsDBNull(4) ? null : reader.GetBoolean(4), reader.GetDateTime(5), reader.IsDBNull(6) ? null : reader.GetDateTime(6));
}
