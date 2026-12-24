// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Security.Claims;
using PluralBridge.Api.Controllers;

namespace PluralBridge.Api.Relationships;

/// <summary>Object plus its selected anchor occurrence. Member branches start at the containing anchor.</summary>
public sealed record RelationshipEndpoint(string? ObjectType, Guid ObjectId,
    string? AnchorObjectType, Guid AnchorObjectId, string? Branch);
public sealed record RelationshipPolicy(string? VisibilityMode, int? VisibilityTypeId, string? PermissionMode, string? PermissionCode);
public sealed record RelationshipMyselfState(bool? IsEvolving, bool? IsUnknown, bool? IsArchived);
public sealed record RelationshipMyselfReadRequest(RelationshipEndpoint? Source);
public sealed record RelationshipMyselfSaveRequest(RelationshipEndpoint? Source, RelationshipMyselfState? State, RelationshipMyselfState? Expected,
    RelationshipPolicy? Policy = null, RelationshipPolicy? ExpectedPolicy = null);
public sealed record RelationshipOtherReadRequest(RelationshipEndpoint? Source, RelationshipEndpoint? Target);
public sealed record RelationshipOutgoingReadRequest(RelationshipEndpoint? Source, IReadOnlyList<RelationshipEndpoint>? Candidates);
public sealed record RelationshipOutgoingSelection(RelationshipEndpoint Target, string RelationshipTypeCode);
public sealed record RelationshipDialogSaveRequest(IReadOnlyList<RelationshipMyselfSaveRequest?>? Myself,
    IReadOnlyList<RelationshipOtherSaveRequest?>? Other);
public sealed record RelationshipDialogSaveResult(int MyselfCount, int OtherCount);
public sealed record RelationshipDialogReadRequest(IReadOnlyList<RelationshipEndpoint>? Occurrences);
public sealed record RelationshipDialogOutgoing(RelationshipEndpoint Target, string RelationshipTypeCode, Guid AnchorRelationshipId, RelationshipPolicy Policy);
public sealed record RelationshipDialogSource(RelationshipEndpoint Source, RelationshipMyselfSelection Myself, IReadOnlyList<RelationshipDialogOutgoing> Outgoing);
public sealed record RelationshipDialogSelection(IReadOnlyList<RelationshipDialogSource> Sources, RelationshipPolicy NewRelationshipPolicy)
{
    public IReadOnlyList<RelationshipDialogTreeRow> RelationshipRows { get; init; } = [];
}

/// <summary>One stored directional statement under its endpoint in the dialog tree.</summary>
public sealed class RelationshipDialogTreeRow
{
    public string ObjectType { get; set; } = "";
    public Guid ObjectId { get; set; }
    public string? OtherObjectType { get; set; }
    public Guid? OtherObjectId { get; set; }
    public bool IsIncoming { get; set; }
    public string RelationshipTypeCode { get; set; } = "";
    public Guid? AnchorRelationshipId { get; set; }
    public string? FieldName { get; set; }
    public string? OtherObjectName { get; set; }
    public string LabelText { get; set; } = "";
    public long RelationshipRowRank { get; set; }
}
public sealed record RelationshipOtherChange(string? RelationshipTypeCode, RelationshipPolicy? Policy);
public sealed record RelationshipOtherExpected(Guid? AnchorRelationshipId, string? RelationshipTypeCode, RelationshipPolicy? Policy);
public sealed record RelationshipOtherSaveRequest(RelationshipEndpoint? Source, RelationshipEndpoint? Target,
    RelationshipOtherChange? State, RelationshipOtherExpected? Expected);
public sealed record RelationshipMyselfSelection(string ObjectType, Guid ObjectId, string? ObjectName,
    bool IsEvolving, bool IsUnknown, bool IsArchived, RelationshipPolicy? Policy = null);
public sealed record RelationshipOtherSelection(Guid AccountId, string SourceObjectType, Guid SourceObjectId, string? SourceName,
    string TargetObjectType, Guid TargetObjectId, string? TargetName, Guid? AnchorRelationshipId,
    string RelationshipTypeCode, string RelationshipLabel, RelationshipPolicy? Policy, DateTime? CreatedAtUtc, DateTime? UpdatedAtUtc,
    RelationshipPolicy? NewRelationshipPolicy = null);

public sealed class RelationshipException(int status, string message) : Exception(message)
{
    public int Status { get; } = status;
}

public interface IRelationshipGateway
{
    Task<RelationshipMyselfSelection> ReadMyselfAsync(ClaimsPrincipal user, RelationshipEndpoint source, CancellationToken token);
    Task<RelationshipMyselfSelection> SaveMyselfAsync(ClaimsPrincipal user, RelationshipMyselfSaveRequest request, CancellationToken token);
    Task<RelationshipOtherSelection> ReadOtherAsync(ClaimsPrincipal user, RelationshipOtherReadRequest request, CancellationToken token);
    Task<IReadOnlyList<RelationshipOutgoingSelection>> ReadOutgoingAsync(ClaimsPrincipal user, RelationshipOutgoingReadRequest request, CancellationToken token);
    Task<RelationshipDialogSelection> ReadDialogAsync(ClaimsPrincipal user, RelationshipDialogReadRequest request, CancellationToken token);
    Task<RelationshipDialogSaveResult> SaveDialogAsync(ClaimsPrincipal user, RelationshipDialogSaveRequest request, CancellationToken token);
    Task<RelationshipOtherSelection> SaveOtherAsync(ClaimsPrincipal user, RelationshipOtherSaveRequest request, CancellationToken token);
}

internal static class RelationshipValidation
{
    internal static string? EndpointError(RelationshipEndpoint? endpoint)
    {
        if (endpoint is null || endpoint.ObjectType is not ("member" or "system" or "group" or "place") || endpoint.ObjectId == Guid.Empty)
            return "A valid relationship object is required.";
        if (endpoint.AnchorObjectType is not ("system" or "group" or "place") || endpoint.AnchorObjectId == Guid.Empty
            || endpoint.Branch is null || endpoint.Branch.Length > 2048
            || !AnchorWriteAuthorization.TryReadBranch(endpoint.Branch, endpoint.AnchorObjectType, endpoint.AnchorObjectId, out _))
            return "A valid selected anchor and its complete branch are required.";
        if (endpoint.ObjectType != "member" && (endpoint.ObjectType != endpoint.AnchorObjectType || endpoint.ObjectId != endpoint.AnchorObjectId))
            return "An anchor relationship endpoint must match its selected anchor.";
        return null;
    }
    internal static string? PairError(RelationshipEndpoint? source, RelationshipEndpoint? target)
    {
        var error = EndpointError(source) ?? EndpointError(target);
        if (error is not null) return error;
        if ((source!.ObjectType == "member") != (target!.ObjectType == "member"))
            return "Anchors relate to anchors; Members relate to Members.";
        return source.ObjectType == target.ObjectType && source.ObjectId == target.ObjectId
            ? "Other requires two different objects." : null;
    }
    internal static string? OutgoingError(RelationshipOutgoingReadRequest? request)
    {
        var error=EndpointError(request?.Source);
        if (error is not null) return error;
        if (request!.Candidates is null || request.Candidates.Count > 4096)
            return "Supply the target occurrences from the current map.";
        foreach (var candidate in request.Candidates)
            if (PairError(request.Source,candidate) is { } candidateError) return candidateError;
        return null;
    }
    internal static string? DialogError(RelationshipDialogReadRequest? request)
    {
        if (request?.Occurrences is null || request.Occurrences.Count > 4096)
            return "Supply the occurrences from the current map.";
        foreach (var occurrence in request.Occurrences)
            if (EndpointError(occurrence) is { } error) return error;
        return null;
    }
    internal static string? DialogSaveError(RelationshipDialogSaveRequest? request)
    {
        if (request?.Myself is null || request.Other is null ||
            (long)request.Myself.Count + request.Other.Count is < 1 or > 4096)
            return "Supply between 1 and 4096 changed relationship selections.";
        var objects = new HashSet<(string?, Guid)>();
        foreach (var change in request.Myself)
        {
            if (MyselfSaveError(change) is { } error) return error;
            if ((PolicyError(change!.Policy) ?? PolicyError(change.ExpectedPolicy)) is { } policyError) return policyError;
            if (!objects.Add((change.Source!.ObjectType, change.Source.ObjectId)))
                return "Duplicate Myself selection.";
        }
        var pairs = new HashSet<(string?, Guid, string?, Guid)>();
        foreach (var change in request.Other)
        {
            if (OtherSaveError(change) is { } error) return error;
            if (!pairs.Add((change!.Source!.ObjectType, change.Source.ObjectId, change.Target!.ObjectType, change.Target.ObjectId)))
                return "Duplicate directional relationship selection.";
        }
        return null;
    }
    internal static string? PolicyError(RelationshipPolicy? policy)
    {
        if (policy is null) return "The relationship visibility and permissions are required.";
        if (policy.VisibilityMode is not ("unset" or "inherit" or "explicit")) return "Invalid visibility mode.";
        if (policy.VisibilityMode == "explicit" ? policy.VisibilityTypeId is not (1 or 2 or 3) : policy.VisibilityTypeId is not null)
            return "Explicit visibility requires type 1, 2, or 3; other modes require no type.";
        if (policy.PermissionMode is not ("unset" or "inherit" or "explicit")) return "Invalid permission mode.";
        if (policy.PermissionMode == "explicit" ? policy.PermissionCode is not ("viewer" or "editor" or "manager" or "owner") : policy.PermissionCode is not null)
            return "Explicit permission requires a valid code; other modes require no code.";
        return null;
    }
    internal static bool Complete(RelationshipMyselfState? state)
        => state?.IsEvolving is not null && state.IsUnknown is not null && state.IsArchived is not null;
    internal static string? MyselfSaveError(RelationshipMyselfSaveRequest? request)
    {
        var error = EndpointError(request?.Source);
        if (error is not null) return error;
        if (!Complete(request?.State) || !Complete(request?.Expected))
            return "All new and expected Myself checkbox states are required.";
        // Older flag-only callers preserve the collection's current policy.
        if (request!.Policy is null && request.ExpectedPolicy is null) return null;
        return PolicyError(request.Policy) ?? PolicyError(request.ExpectedPolicy);
    }
    internal static bool OtherType(string? type) => type is "none" or "friend" or "sibling" or "associated" or "related";
    internal static string? OtherSaveError(RelationshipOtherSaveRequest? request)
    {
        var error = PairError(request?.Source, request?.Target);
        if (error is not null) return error;
        if (request!.State is null || request.Expected is null || !OtherType(request.State.RelationshipTypeCode) || !OtherType(request.Expected.RelationshipTypeCode))
            return "New and expected Other relationship states are required.";
        if ((request.State.RelationshipTypeCode == "friend" || request.Expected.RelationshipTypeCode == "friend") && request.Source!.ObjectType != "member")
            return "Friend is available only between Members.";
        if (request.State.RelationshipTypeCode == "none")
        {
            if (request.State.Policy is not null) return "None removes the statement and requires no new policy.";
        }
        else if (PolicyError(request.State.Policy) is { } stateError) return stateError;
        if (request.Expected.RelationshipTypeCode == "none")
        {
            if (request.Expected.AnchorRelationshipId is not null || request.Expected.Policy is not null)
                return "Expected None requires no relationship ID or policy.";
        }
        else
        {
            if (request.Expected.AnchorRelationshipId is null || request.Expected.AnchorRelationshipId == Guid.Empty)
                return "The loaded relationship ID is required.";
            if (PolicyError(request.Expected.Policy) is { } expectedError) return expectedError;
        }
        return null;
    }
}
