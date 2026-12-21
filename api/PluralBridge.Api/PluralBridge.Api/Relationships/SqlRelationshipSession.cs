// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Diagnostics;
using System.Security.Claims;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Relationships;

internal sealed class SqlRelationshipSessionFactory(IConfiguration configuration, ILogger<SqlRelationshipSessionFactory> logger) : IRelationshipSessionFactory
{
    public async Task<IRelationshipSession> OpenAsync(ClaimsPrincipal user, CancellationToken token)
    {
        var connectionString=configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString)) throw new RelationshipException(500,"The database connection is not configured.");
        var connection=new SqlConnection(connectionString);
        try
        {
            await connection.OpenAsync(token);
            var account=await AccessContextHelper.ResolveCurrentAccountAsync(connection,user,token);
            if (account is null || !account.AccountStatus.IsActive)
                throw new RelationshipException(401,"The signed-in account could not be resolved.");
            await AnchorMemberProfileSave.CreateGraphTablesAsync(connection,token);
            var transaction=(SqlTransaction)await connection.BeginTransactionAsync(token);
            return new SqlRelationshipSession(connection,transaction,account.AccountId);
        }
        catch
        {
            try { await connection.DisposeAsync(); }
            catch (Exception cleanup)
            {
                logger.LogError("Relationship connection cleanup failed ({FailureType}); TraceId={TraceId}.",
                    cleanup.GetType().Name,Activity.Current?.TraceId.ToString());
            }
            throw;
        }
    }
}

internal sealed class SqlRelationshipSession(SqlConnection connection, SqlTransaction transaction, Guid accountId) : IRelationshipSession
{
    public async Task RequireAsync(RelationshipEndpoint endpoint, bool write, CancellationToken token)
    {
        if (endpoint.ObjectType=="member")
        {
            // Source and target may both be Members. Each graph build starts empty;
            // copying prior topology into ExistingGraphEdges would duplicate paths.
            await using (var reset=new SqlCommand("DELETE FROM #GraphEdges; DELETE FROM #WalkTopology; DELETE FROM #SystemEdgeLabels; DELETE FROM #TopologyEdges;",connection,transaction))
                await reset.ExecuteNonQueryAsync(token);
            if (write)
                await AnchorMemberProfileSave.RequireMemberWriteAsync(connection,transaction,accountId,endpoint.ObjectId,
                    endpoint.AnchorObjectType!,endpoint.AnchorObjectId,endpoint.Branch,token);
            else
                await AnchorMemberProfileSave.RequireMemberReadAsync(connection,transaction,accountId,endpoint.ObjectId,
                    endpoint.AnchorObjectType!,endpoint.AnchorObjectId,endpoint.Branch,token);
        }
        else if (write)
            await AnchorWriteAuthorization.RequireAsync(connection,transaction,accountId,endpoint.ObjectType!,endpoint.ObjectId,endpoint.Branch,token);
        else
            await AnchorWriteAuthorization.RequireReadAsync(connection,transaction,accountId,endpoint.ObjectType!,endpoint.ObjectId,endpoint.Branch,token);
    }
    private SqlCommand Command(string procedure)
    {
        var command=new SqlCommand(procedure,connection,transaction) { CommandType=CommandType.StoredProcedure };
        command.Parameters.Add("@AccountId",SqlDbType.UniqueIdentifier).Value=accountId;
        return command;
    }
    private static void Text(SqlCommand command,string name,string? value)
        => command.Parameters.Add(name,SqlDbType.NVarChar,-1).Value=(object?)value??DBNull.Value;
    private static void Id(SqlCommand command,string name,Guid? value)
        => command.Parameters.Add(name,SqlDbType.UniqueIdentifier).Value=(object?)value??DBNull.Value;
    private static void Policy(SqlCommand command,RelationshipPolicy? policy,string prefix="")
    {
        Text(command,"@"+prefix+"VisibilityMode",policy?.VisibilityMode);
        command.Parameters.Add("@"+prefix+"VisibilityTypeId",SqlDbType.Int).Value=(object?)policy?.VisibilityTypeId??DBNull.Value;
        Text(command,"@"+prefix+"PermissionMode",policy?.PermissionMode);
        Text(command,"@"+prefix+"PermissionCode",policy?.PermissionCode);
    }
    private static void Pair(SqlCommand command,RelationshipEndpoint source,RelationshipEndpoint target)
    {
        Text(command,"@SourceObjectType",source.ObjectType); Id(command,"@SourceObjectId",source.ObjectId);
        Text(command,"@TargetObjectType",target.ObjectType); Id(command,"@TargetObjectId",target.ObjectId);
    }
    private static string? NullableText(SqlDataReader reader,string name)
        => reader.IsDBNull(reader.GetOrdinal(name)) ? null : reader.GetString(reader.GetOrdinal(name));
    private static Guid? NullableId(SqlDataReader reader,string name)
        => reader.IsDBNull(reader.GetOrdinal(name)) ? null : reader.GetGuid(reader.GetOrdinal(name));
    private static DateTime? NullableTime(SqlDataReader reader,string name)
        => reader.IsDBNull(reader.GetOrdinal(name)) ? null : reader.GetDateTime(reader.GetOrdinal(name));
    private static async Task<RelationshipOtherSelection> ReadOtherResult(SqlCommand command,CancellationToken token)
    {
        await using var reader=await command.ExecuteReaderAsync(token);
        if (!await reader.ReadAsync(token)) throw new InvalidOperationException("Relationship procedure returned no selection.");
        var id=NullableId(reader,"AnchorRelationshipId");
        RelationshipPolicy? policy=id is null ? null : new(NullableText(reader,"VisibilityMode"),
            reader.IsDBNull(reader.GetOrdinal("VisibilityTypeId")) ? null : reader.GetInt32(reader.GetOrdinal("VisibilityTypeId")),
            NullableText(reader,"PermissionMode"),NullableText(reader,"PermissionCode"));
        return new(reader.GetGuid(reader.GetOrdinal("AccountId")),reader.GetString(reader.GetOrdinal("SourceObjectType")),reader.GetGuid(reader.GetOrdinal("SourceObjectId")),
            NullableText(reader,"SourceName"),reader.GetString(reader.GetOrdinal("TargetObjectType")),reader.GetGuid(reader.GetOrdinal("TargetObjectId")),NullableText(reader,"TargetName"),
            id,reader.GetString(reader.GetOrdinal("RelationshipTypeCode")),reader.GetString(reader.GetOrdinal("RelationshipLabel")),policy,
            NullableTime(reader,"CreatedAtUtc"),NullableTime(reader,"UpdatedAtUtc"));
    }
    private static async Task<RelationshipMyselfSelection> ReadMyselfResult(SqlCommand command,CancellationToken token)
    {
        await using var reader=await command.ExecuteReaderAsync(token);
        if (!await reader.ReadAsync(token)) throw new InvalidOperationException("Myself procedure returned no selection.");
        return new(reader.GetString(reader.GetOrdinal("ObjectType")),reader.GetGuid(reader.GetOrdinal("ObjectId")),NullableText(reader,"ObjectName"),
            reader.GetBoolean(reader.GetOrdinal("IsEvolving")),reader.GetBoolean(reader.GetOrdinal("IsUnknown")),reader.GetBoolean(reader.GetOrdinal("IsArchived")),
            new RelationshipPolicy(NullableText(reader,"VisibilityMode"),
                reader.IsDBNull(reader.GetOrdinal("VisibilityTypeId")) ? null : reader.GetInt32(reader.GetOrdinal("VisibilityTypeId")),
                NullableText(reader,"PermissionMode"),NullableText(reader,"PermissionCode")));
    }
    public async Task<RelationshipMyselfSelection> ReadMyselfAsync(RelationshipEndpoint source,CancellationToken token)
    {
        await using var command=Command("dbo.pb_read_relationship_myself");
        Text(command,"@ObjectType",source.ObjectType); Id(command,"@ObjectId",source.ObjectId);
        return await ReadMyselfResult(command,token);
    }
    public async Task<RelationshipMyselfSelection> SaveMyselfAsync(RelationshipMyselfSaveRequest request,CancellationToken token)
    {
        await using var command=Command("dbo.pb_save_relationship_myself");
        Text(command,"@ObjectType",request.Source!.ObjectType); Id(command,"@ObjectId",request.Source.ObjectId);
        command.Parameters.Add("@IsEvolving",SqlDbType.Bit).Value=request.State!.IsEvolving!.Value;
        command.Parameters.Add("@IsUnknown",SqlDbType.Bit).Value=request.State.IsUnknown!.Value;
        command.Parameters.Add("@IsArchived",SqlDbType.Bit).Value=request.State.IsArchived!.Value;
        command.Parameters.Add("@ExpectedIsEvolving",SqlDbType.Bit).Value=request.Expected!.IsEvolving!.Value;
        command.Parameters.Add("@ExpectedIsUnknown",SqlDbType.Bit).Value=request.Expected.IsUnknown!.Value;
        command.Parameters.Add("@ExpectedIsArchived",SqlDbType.Bit).Value=request.Expected.IsArchived!.Value;
        if (request.Policy is not null)
        {
            Policy(command,request.Policy);
            Policy(command,request.ExpectedPolicy,"Expected");
        }
        return await ReadMyselfResult(command,token);
    }
    public async Task<RelationshipOtherSelection> ReadOtherAsync(RelationshipOtherReadRequest request,CancellationToken token)
    {
        await using var command=Command("dbo.pb_read_relationship_other");
        Pair(command,request.Source!,request.Target!);
        var selection=await ReadOtherResult(command,token);
        return selection.RelationshipTypeCode=="none"
            ? selection with { NewRelationshipPolicy=await ReadDefaultPolicyAsync(token) }
            : selection;
    }
    public async Task<IReadOnlyList<StoredOutgoingRelationship>> ReadOutgoingAsync(RelationshipEndpoint source,CancellationToken token)
    {
        // Source-owned statements only. Incoming projections are never treated as outgoing.
        await using var command=new SqlCommand("""
            SELECT TargetObjectType, TargetObjectId, RelationshipTypeCode
            FROM dbo.pb_anchor_relationships
            WHERE AccountId=@AccountId AND SourceObjectType=@SourceObjectType
              AND SourceObjectId=@SourceObjectId AND TargetObjectId IS NOT NULL
            ORDER BY TargetObjectType, TargetObjectId;
            """,connection,transaction);
        Id(command,"@AccountId",accountId);
        Text(command,"@SourceObjectType",source.ObjectType);
        Id(command,"@SourceObjectId",source.ObjectId);
        var result=new List<StoredOutgoingRelationship>();
        await using var reader=await command.ExecuteReaderAsync(token);
        while (await reader.ReadAsync(token)) result.Add(new(reader.GetString(0),reader.GetGuid(1),reader.GetString(2)));
        return result;
    }
    public async Task<RelationshipPolicy> ReadDefaultPolicyAsync(CancellationToken token)
    {
        // Read database metadata only. No policy is invented in the dialog or API.
        await using var command=new SqlCommand("""
            SELECT c.name, d.definition
            FROM sys.columns AS c
            LEFT JOIN sys.default_constraints AS d
              ON d.parent_object_id=c.object_id AND d.parent_column_id=c.column_id
            WHERE c.object_id=OBJECT_ID(N'dbo.pb_anchor_relationships')
              AND c.name IN (N'VisibilityMode',N'VisibilityTypeId',N'PermissionMode',N'PermissionCode');
            """,connection,transaction);
        var definitions=new Dictionary<string,string?>(StringComparer.Ordinal);
        await using var reader=await command.ExecuteReaderAsync(token);
        while (await reader.ReadAsync(token))
            definitions[reader.GetString(0)]=reader.IsDBNull(1)?null:reader.GetString(1);
        return PolicyFromDatabaseDefaults(definitions);
    }
    internal static RelationshipPolicy PolicyFromDatabaseDefaults(IReadOnlyDictionary<string,string?> definitions)
    {
        string? Literal(string column)
        {
            if (!definitions.TryGetValue(column,out var expression))
                throw new InvalidOperationException("Relationship policy column is missing: "+column);
            if (expression is null) return null;
            var value=expression.Trim();
            while (value.StartsWith('(') && value.EndsWith(')')) value=value[1..^1].Trim();
            if (value.Equals("NULL",StringComparison.OrdinalIgnoreCase)) return null;
            if (value.StartsWith("N'",StringComparison.OrdinalIgnoreCase)) value=value[1..];
            if (value.StartsWith('\'') && value.EndsWith('\'')) value=value[1..^1].Replace("''","'");
            return value;
        }
        var typeLiteral=Literal("VisibilityTypeId");
        int? visibilityType=null;
        if (typeLiteral is not null)
        {
            if (!int.TryParse(typeLiteral,System.Globalization.NumberStyles.Integer,
                    System.Globalization.CultureInfo.InvariantCulture,out var parsed))
                throw new InvalidOperationException("Unsupported database visibility default.");
            visibilityType=parsed;
        }
        var policy=new RelationshipPolicy(Literal("VisibilityMode"),visibilityType,
            Literal("PermissionMode"),Literal("PermissionCode"));
        if (RelationshipValidation.PolicyError(policy) is { } error)
            throw new InvalidOperationException("Invalid database relationship defaults: "+error);
        return policy;
    }
    public async Task<RelationshipOtherSelection> SaveOtherAsync(RelationshipOtherSaveRequest request,CancellationToken token)
    {
        await using var command=Command("dbo.pb_save_relationship_other");
        Pair(command,request.Source!,request.Target!);
        Text(command,"@RelationshipTypeCode",request.State!.RelationshipTypeCode); Policy(command,request.State.Policy);
        Id(command,"@ExpectedAnchorRelationshipId",request.Expected!.AnchorRelationshipId);
        Text(command,"@ExpectedRelationshipTypeCode",request.Expected.RelationshipTypeCode); Policy(command,request.Expected.Policy,"Expected");
        return await ReadOtherResult(command,token);
    }
    public Task CommitAsync(CancellationToken token)=>transaction.CommitAsync(token);
    public Task RollbackAsync(CancellationToken token)=>transaction.RollbackAsync(token);
    public async ValueTask DisposeAsync()
    {
        try { await transaction.DisposeAsync(); }
        finally { await connection.DisposeAsync(); }
    }
}
