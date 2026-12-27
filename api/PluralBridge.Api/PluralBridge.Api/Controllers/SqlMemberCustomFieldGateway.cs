// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Data;
using System.Data.Common;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Notes;

namespace PluralBridge.Api.Controllers;

internal sealed class SqlMemberCustomFieldGateway(IConfiguration configuration) : IMemberCustomFieldGateway
{
    private async Task<SqlConnection> OpenAsync(CancellationToken cancellationToken)
    {
        var connectionString = configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString))
            throw new MemberCustomFieldException(500, "The database connection is not configured.");
        var connection = new SqlConnection(connectionString);
        try { await connection.OpenAsync(cancellationToken); return connection; }
        catch { await connection.DisposeAsync(); throw; }
    }

    public async Task<IReadOnlyList<MemberCustomField>> ReadAsync(ClaimsPrincipal user, Guid memberId,
        MemberCustomFieldAnchor anchor, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        var account = await AccessContextHelper.ResolveCurrentAccountAsync(connection, user, cancellationToken)
            ?? throw new MemberCustomFieldException(401, "The signed-in account could not be resolved.");
        return await ReadAuthorizedAsync(async () =>
        {
            var bundle = await AnchorMemberProfileReader.ExecuteAsync(connection, account.Email,
                anchor.ObjectType, anchor.Name, anchor.Branch, cancellationToken);
            return SqlMemberNotesGateway.CanRead(bundle, memberId,
                new MemberNotesAnchor(anchor.ObjectType, anchor.ObjectId, anchor.Name, anchor.Branch));
        }, async () =>
        {
            await using var command = BuildReadCommand(connection, account.AccountId, memberId);
            await using var reader = await command.ExecuteReaderAsync(cancellationToken);
            var fields = new List<MemberCustomField>();
            while (await reader.ReadAsync(cancellationToken)) fields.Add(ReadField(reader));
            if (await reader.NextResultAsync(cancellationToken))
                throw new InvalidOperationException("Unexpected member custom fields read result.");
            return fields;
        });
    }

    public async Task<MemberCustomField> SaveAsync(ClaimsPrincipal user, Guid memberId, MemberCustomFieldAnchor anchor,
        string operation, Guid? fieldId, string? fieldName, string? description, CancellationToken cancellationToken)
    {
        await using var connection = await OpenAsync(cancellationToken);
        var account = await AccessContextHelper.ResolveCurrentAccountAsync(connection, user, cancellationToken)
            ?? throw new MemberCustomFieldException(401, "The signed-in account could not be resolved.");
        await AnchorMemberProfileSave.CreateGraphTablesAsync(connection, cancellationToken);
        await using var transaction = (SqlTransaction)await connection.BeginTransactionAsync(cancellationToken);
        // Transaction disposal rolls back on authorization, SQL status, result-contract or cancellation failure.
        return await SaveAuthorizedAsync(
            () => AnchorMemberProfileSave.RequireMemberWriteAsync(connection, transaction, account.AccountId,
                memberId, anchor.ObjectType, anchor.ObjectId, anchor.Branch, cancellationToken),
            async () =>
            {
                await using var command = BuildSaveCommand(connection, transaction, account.AccountId, memberId,
                    operation, fieldId, fieldName, description);
                var rows = new List<(MemberCustomField Field, bool IsDeleted)>();
                await using (var reader = await command.ExecuteReaderAsync(cancellationToken))
                {
                    while (await reader.ReadAsync(cancellationToken))
                        rows.Add((ReadField(reader), reader.GetBoolean(6)));
                    if (await reader.NextResultAsync(cancellationToken))
                        throw new InvalidOperationException("Unexpected member custom field save result.");
                }
                // SQL return status is populated only once the data reader has closed.
                if (command.Parameters["@ReturnCode"].Value is not int status)
                    throw new InvalidOperationException("Missing member custom field save status.");
                return ConfirmSave(status, operation, fieldId, rows);
            },
            () => transaction.CommitAsync(cancellationToken));
    }

    internal static async Task<IReadOnlyList<MemberCustomField>> ReadAuthorizedAsync(
        Func<Task<bool>> authorize, Func<Task<IReadOnlyList<MemberCustomField>>> execute)
    {
        if (!await authorize()) throw new MemberCustomFieldException(403, "Access to this member on the selected branch was denied.");
        return await execute();
    }

    internal static async Task<MemberCustomField> SaveAuthorizedAsync(Func<Task> authorize,
        Func<Task<MemberCustomField>> execute, Func<Task> commit)
    {
        await authorize();
        var field = await execute();
        await commit();
        return field;
    }

    internal static SqlCommand BuildReadCommand(SqlConnection connection, Guid accountId, Guid memberId)
    {
        var command = new SqlCommand("dbo.pb_read_member_custom_fields", connection)
        { CommandType = CommandType.StoredProcedure };
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;
        command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
        return command;
    }

    internal static SqlCommand BuildSaveCommand(SqlConnection connection, SqlTransaction? transaction,
        Guid accountId, Guid memberId, string operation, Guid? fieldId, string? fieldName, string? description)
    {
        var command = new SqlCommand("dbo.pb_save_member_custom_field", connection, transaction)
        { CommandType = CommandType.StoredProcedure };
        command.Parameters.Add("@AccountId", SqlDbType.UniqueIdentifier).Value = accountId;
        command.Parameters.Add("@MemberId", SqlDbType.UniqueIdentifier).Value = memberId;
        command.Parameters.Add("@Operation", SqlDbType.NVarChar, 16).Value = operation;
        command.Parameters.Add("@CustomFieldId", SqlDbType.UniqueIdentifier).Value = (object?)fieldId ?? DBNull.Value;
        command.Parameters.Add("@FieldName", SqlDbType.NVarChar, -1).Value = (object?)fieldName ?? DBNull.Value;
        command.Parameters.Add("@Description", SqlDbType.NVarChar, -1).Value = (object?)description ?? DBNull.Value;
        command.Parameters.Add("@ReturnCode", SqlDbType.Int).Direction = ParameterDirection.ReturnValue;
        return command;
    }

    internal static MemberCustomField ReadField(DbDataReader reader) => new(
        reader.GetGuid(0), reader.GetString(1), reader.IsDBNull(2) ? null : reader.GetString(2),
        reader.IsDBNull(3) ? null : reader.GetInt32(3), DateTime.SpecifyKind(reader.GetDateTime(4), DateTimeKind.Utc),
        reader.IsDBNull(5) ? null : DateTime.SpecifyKind(reader.GetDateTime(5), DateTimeKind.Utc));

    internal static MemberCustomField ConfirmSave(int status, string operation, Guid? fieldId,
        IReadOnlyList<(MemberCustomField Field, bool IsDeleted)> rows)
    {
        if (status != 0)
        {
            if (rows.Count != 0) throw new InvalidOperationException("Rejected custom field save returned data.");
            Exception failure = status switch
            {
                1 => new MemberCustomFieldException(400, "Invalid member custom field input."),
                2 => new MemberCustomFieldException(403, "Access to this member was denied."),
                3 => new MemberCustomFieldException(409, "Archived members cannot be edited."),
                4 => new MemberCustomFieldException(404, "The custom field was not found for this member."),
                5 => new MemberCustomFieldException(409, "The member custom field rank limit has been reached."),
                _ => new InvalidOperationException("Unknown member custom field save status.")
            };
            throw failure;
        }
        if (rows.Count != 1 || rows[0].Field.CustomFieldId == Guid.Empty ||
            (operation != "add" && rows[0].Field.CustomFieldId != fieldId) ||
            rows[0].IsDeleted != (operation == "delete"))
            throw new InvalidOperationException("Unexpected member custom field save confirmation.");
        return rows[0].Field;
    }
}
