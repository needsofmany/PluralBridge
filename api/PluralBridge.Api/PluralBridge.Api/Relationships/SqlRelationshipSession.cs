// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Data;
using System.Diagnostics;
using System.Security.Claims;
using System.Text.Json;
using Dapper;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Controllers;
using PluralBridge.Api.Logging;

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
            var connectionWatch=Stopwatch.StartNew();
            try { await connection.OpenAsync(token); }
            finally
            {
                connectionWatch.Stop();
                DialogReadDiagnostics.RecordConnection(connectionWatch.Elapsed);
            }
            var account=await DialogReadDiagnostics.MeasureSqlAsync("account_resolve",
                () => AccessContextHelper.ResolveCurrentAccountAsync(connection,user,token));
            if (account is null || !account.AccountStatus.IsActive)
                throw new RelationshipException(401,"The signed-in account could not be resolved.");
            DialogReadDiagnostics.RememberAccount(account.AccountId);
            await DialogReadDiagnostics.MeasureSqlAsync("graph_tables",
                () => AnchorMemberProfileSave.CreateGraphTablesAsync(connection,token));
            var transaction=(SqlTransaction)await connection.BeginTransactionAsync(token);
            DialogReadDiagnostics.BeginTransaction();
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

    public async Task<IRelationshipSession> OpenDialogAsync(ClaimsPrincipal user, CancellationToken token)
    {
        var connectionString=configuration.GetConnectionString(Globals.connectionString);
        if (string.IsNullOrWhiteSpace(connectionString)) throw new RelationshipException(500,"The database connection is not configured.");
        var connection=new SqlConnection(connectionString);
        try
        {
            var connectionWatch=Stopwatch.StartNew();
            try { await connection.OpenAsync(token); }
            finally
            {
                connectionWatch.Stop();
                DialogReadDiagnostics.RecordConnection(connectionWatch.Elapsed);
            }
            var accountIdValue=user.FindFirstValue(ClaimTypes.NameIdentifier);
            if (!Guid.TryParse(accountIdValue, out var accountId))
                throw new RelationshipException(401,"The signed-in account could not be resolved.");
            DialogReadDiagnostics.RememberAccount(accountId);
            var transaction=(SqlTransaction)await connection.BeginTransactionAsync(token);
            DialogReadDiagnostics.BeginTransaction();
            return new SqlRelationshipSession(connection,transaction,accountId);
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
    private PolicyDefinitionCatalog? policyCatalog;

    private async Task ValidateNewPolicyAsync(RelationshipPolicy? policy, CancellationToken token)
    {
        // Flag-only Myself updates and Other removal do not write a new policy.
        if (policy is null) return;
        var catalog = policyCatalog ??= PolicyDefinitionCatalog.ForTransaction(connection, transaction, accountId);
        var error = await catalog.ValidateAsync(policy.VisibilityMode, policy.VisibilityTypeId,
            policy.PermissionMode, policy.PermissionCode, token);
        if (error is not null) throw new RelationshipException(400, error);
    }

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
        await ValidateNewPolicyAsync(request.Policy, token);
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
        var definitions=await DialogReadDiagnostics.MeasureSqlAsync("defaults", async () =>
        {
            var found=new Dictionary<string,string?>(StringComparer.Ordinal);
            await using var reader=await command.ExecuteReaderAsync(token);
            while (await reader.ReadAsync(token))
                found[reader.GetString(0)]=reader.IsDBNull(1)?null:reader.GetString(1);
            return found;
        });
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
        await ValidateNewPolicyAsync(request.State?.Policy, token);
        await using var command=Command("dbo.pb_save_relationship_other");
        Pair(command,request.Source!,request.Target!);
        Text(command,"@RelationshipTypeCode",request.State!.RelationshipTypeCode); Policy(command,request.State.Policy);
        Id(command,"@ExpectedAnchorRelationshipId",request.Expected!.AnchorRelationshipId);
        Text(command,"@ExpectedRelationshipTypeCode",request.Expected.RelationshipTypeCode); Policy(command,request.Expected.Policy,"Expected");
        return await ReadOtherResult(command,token);
    }
    public async Task<RelationshipDialogSelection> ReadDialogSelectionAsync(IReadOnlyList<RelationshipEndpoint> occurrences, CancellationToken token)
    {
        var payload = JsonSerializer.Serialize(occurrences.Select((occurrence, index) => new
        {
            occurrenceIndex = index,
            objectType = occurrence.ObjectType,
            objectId = occurrence.ObjectId,
            anchorObjectType = occurrence.AnchorObjectType,
            anchorObjectId = occurrence.AnchorObjectId,
            branch = occurrence.Branch
        }));

        DialogDefaultRow defaults;
        List<DialogSourceRow> sourceRows;
        List<DialogOutgoingRow> outgoingRows;
        List<RelationshipDialogTreeRow> relationshipRows;
        var authorizationWatch = Stopwatch.StartNew();
        try
        {
            (defaults, sourceRows, outgoingRows, relationshipRows) = await DialogReadDiagnostics.MeasureSqlAsync("dialog_read", async () =>
            {
                await using var grid = await connection.QueryMultipleAsync(new CommandDefinition(
                    """
                    EXEC dbo.pb_read_relationship_dialog @AccountId = @AccountId, @Occurrences = @Occurrences;
                    EXEC dbo.pb_show_tree_relationship_rows_for_account @AccountId = @AccountId;
                    """,
                    new { AccountId = accountId, Occurrences = payload },
                    transaction,
                    commandType: CommandType.Text,
                    cancellationToken: token));
                var defaultRow = await grid.ReadSingleAsync<DialogDefaultRow>();
                var sourcesRead = (await grid.ReadAsync<DialogSourceRow>()).AsList();
                var outgoingRead = (await grid.ReadAsync<DialogOutgoingRow>()).AsList();
                var relationshipRead = (await grid.ReadAsync<RelationshipDialogTreeRow>()).AsList();
                return (defaultRow, sourcesRead, outgoingRead, relationshipRead);
            });
        }
        catch (SqlException error) when (error.Number == 51401)
        {
            throw new RelationshipException(401, "The signed-in account could not be resolved.");
        }
        authorizationWatch.Stop();
        DialogReadDiagnostics.RecordAuthorization(authorizationWatch.Elapsed);

        var assemblyWatch = Stopwatch.StartNew();
        var outgoingBySource = outgoingRows
            .GroupBy(row => row.SourceOccurrenceIndex)
            .ToDictionary(group => group.Key, group => group.ToList());
        var sources = new List<RelationshipDialogSource>();
        foreach (var row in sourceRows)
        {
            if (row.OccurrenceIndex < 0 || row.OccurrenceIndex >= occurrences.Count)
                throw new InvalidOperationException("Dialog read returned an unknown source occurrence.");
            var source = occurrences[row.OccurrenceIndex];
            if (source.ObjectType != row.ObjectType || source.ObjectId != row.ObjectId)
                throw new InvalidOperationException("Dialog read returned a source occurrence that does not match the request.");
            var outgoing = new List<RelationshipDialogOutgoing>();
            if (outgoingBySource.TryGetValue(row.OccurrenceIndex, out var sourceOutgoing))
            {
                foreach (var item in sourceOutgoing)
                {
                    if (item.TargetOccurrenceIndex < 0 || item.TargetOccurrenceIndex >= occurrences.Count)
                        throw new InvalidOperationException("Dialog read returned an unknown target occurrence.");
                    outgoing.Add(new(
                        occurrences[item.TargetOccurrenceIndex],
                        item.RelationshipTypeCode,
                        item.AnchorRelationshipId,
                        new RelationshipPolicy(item.VisibilityMode, item.VisibilityTypeId, item.PermissionMode, item.PermissionCode)));
                }
            }
            sources.Add(new(
                source,
                new RelationshipMyselfSelection(
                    row.ObjectType, row.ObjectId, row.ObjectName, row.IsEvolving, row.IsUnknown, row.IsArchived,
                    new RelationshipPolicy(row.VisibilityMode, row.VisibilityTypeId, row.PermissionMode, row.PermissionCode)),
                outgoing));
        }
        var visibleRows = FilterDialogTreeRows(sources, relationshipRows);
        assemblyWatch.Stop();
        DialogReadDiagnostics.RecordAssembly(assemblyWatch.Elapsed);
        return new(sources, new RelationshipPolicy(defaults.VisibilityMode, defaults.VisibilityTypeId, defaults.PermissionMode, defaults.PermissionCode))
        {
            RelationshipRows = visibleRows
        };
    }

    // The peer procedure is account-scoped. The dialog's existing authorization also
    // limits the result to objects with at least one readable occurrence in this request.
    internal static IReadOnlyList<RelationshipDialogTreeRow> FilterDialogTreeRows(
        IEnumerable<RelationshipDialogSource> sources, IEnumerable<RelationshipDialogTreeRow> rows)
    {
        var readable = sources.Select(item => (item.Source.ObjectType, item.Source.ObjectId)).ToHashSet();
        return rows.Where(row => readable.Contains((row.ObjectType, row.ObjectId)) &&
            (row.OtherObjectId is null || readable.Contains((row.OtherObjectType, row.OtherObjectId.Value))))
            .ToList();
    }

    private sealed class DialogDefaultRow
    {
        public string? VisibilityMode { get; set; }
        public int? VisibilityTypeId { get; set; }
        public string? PermissionMode { get; set; }
        public string? PermissionCode { get; set; }
    }

    private sealed class DialogSourceRow
    {
        public int OccurrenceIndex { get; set; }
        public string ObjectType { get; set; } = "";
        public Guid ObjectId { get; set; }
        public string? ObjectName { get; set; }
        public bool IsEvolving { get; set; }
        public bool IsUnknown { get; set; }
        public bool IsArchived { get; set; }
        public string? VisibilityMode { get; set; }
        public int? VisibilityTypeId { get; set; }
        public string? PermissionMode { get; set; }
        public string? PermissionCode { get; set; }
    }

    private sealed class DialogOutgoingRow
    {
        public int SourceOccurrenceIndex { get; set; }
        public int TargetOccurrenceIndex { get; set; }
        public string RelationshipTypeCode { get; set; } = "";
        public Guid AnchorRelationshipId { get; set; }
        public string? VisibilityMode { get; set; }
        public int? VisibilityTypeId { get; set; }
        public string? PermissionMode { get; set; }
        public string? PermissionCode { get; set; }
    }

    public async Task CommitAsync(CancellationToken token)
    {
        try { await DialogReadDiagnostics.MeasureSqlAsync("commit", () => transaction.CommitAsync(token)); }
        finally { DialogReadDiagnostics.EndTransaction(); }
    }
    public async Task RollbackAsync(CancellationToken token)
    {
        try { await DialogReadDiagnostics.MeasureSqlAsync("rollback", () => transaction.RollbackAsync(token)); }
        finally { DialogReadDiagnostics.EndTransaction(); }
    }
    public async ValueTask DisposeAsync()
    {
        try { await transaction.DisposeAsync(); }
        finally
        {
            DialogReadDiagnostics.EndTransaction();
            await connection.DisposeAsync();
        }
    }
}
