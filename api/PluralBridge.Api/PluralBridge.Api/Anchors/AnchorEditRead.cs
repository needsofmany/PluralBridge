// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Anchors;

public sealed record AnchorEditReadRequest(Guid AccountId,string? AnchorType,Guid AnchorId,string? Branch);
public sealed record AnchorEditProfile(string AnchorType,Guid AnchorId,string? DisplayName,string? Description,
    string ParentType,Guid ParentId,bool HasStoredPolicy,string? VisibilityMode,int? VisibilityTypeId,
    string? PermissionMode,string? PermissionCode,string? Color = null);

public interface IAnchorEditReadGateway
{
    Task<AnchorEditProfile> ReadAsync(ClaimsPrincipal user,AnchorEditReadRequest request,CancellationToken token);
}

internal sealed class AnchorEditReadException(int status,string message) : Exception(message)
{
    internal int Status { get; } = status;
}

internal static class AnchorEditReadValidation
{
    internal static bool TryGetParent(AnchorEditReadRequest? request,out (string ObjectType,Guid ObjectId) parent)
    {
        parent=default;
        if (request is null || request.AccountId==Guid.Empty || request.AnchorId==Guid.Empty
            || request.AnchorType is not ("system" or "group" or "place")
            || !AnchorWriteAuthorization.TryReadBranch(request.Branch,request.AnchorType,request.AnchorId,out var nodes))
            return false;
        parent=nodes.Count==1 ? ("account",request.AccountId) : nodes[1];
        return true;
    }
}

internal sealed class SqlAnchorEditReadGateway(IConfiguration configuration) : IAnchorEditReadGateway
{
    public async Task<AnchorEditProfile> ReadAsync(ClaimsPrincipal user,AnchorEditReadRequest request,CancellationToken token)
    {
        if (!AnchorEditReadValidation.TryGetParent(request,out var parent))
            throw new AnchorEditReadException(400,"Invalid anchor occurrence.");
        var connectionString=configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString)) throw new AnchorEditReadException(500,"Anchor editing is unavailable.");
        await using var connection=new SqlConnection(connectionString);
        await connection.OpenAsync(token);
        var account=await AccessContextHelper.ResolveCurrentAccountAsync(connection,user);
        if (account is null) throw new AnchorEditReadException(401,"The signed-in account is unavailable.");
        if (account.AccountId!=request.AccountId) throw new AnchorEditReadException(403,"The signed-in account changed.");
        await using var transaction=(SqlTransaction)await connection.BeginTransactionAsync(token);
        await AnchorWriteAuthorization.RequireCanonicalAsync(connection,transaction,account.AccountId,
            request.AnchorType!,request.AnchorId,request.Branch,token);
        AnchorEditProfile profile;
        await using (var command=new SqlCommand("dbo.pb_read_anchor_for_edit",connection,transaction){CommandType=CommandType.StoredProcedure})
        {
            command.Parameters.Add("@AccountId",SqlDbType.UniqueIdentifier).Value=account.AccountId;
            command.Parameters.Add("@AnchorType",SqlDbType.NVarChar,32).Value=request.AnchorType!;
            command.Parameters.Add("@AnchorId",SqlDbType.UniqueIdentifier).Value=request.AnchorId;
            command.Parameters.Add("@ParentType",SqlDbType.NVarChar,32).Value=parent.ObjectType;
            command.Parameters.Add("@ParentId",SqlDbType.UniqueIdentifier).Value=parent.ObjectId;
            await using var reader=await command.ExecuteReaderAsync(token);
            if (!await reader.ReadAsync(token)) throw new AnchorEditReadException(404,"The anchor placement no longer exists.");
            string? Text(int i)=>reader.IsDBNull(i)?null:reader.GetString(i);
            profile=new AnchorEditProfile(reader.GetString(0),reader.GetGuid(1),Text(2),Text(3),
                reader.GetString(4),reader.GetGuid(5),reader.GetBoolean(6),Text(7),
                reader.IsDBNull(8)?null:reader.GetInt32(8),Text(9),Text(10),Text(11));
            if (await reader.ReadAsync(token)) throw new InvalidOperationException("Duplicate anchor edit profile.");
        }
        await transaction.CommitAsync(token);
        return profile;
    }
}
