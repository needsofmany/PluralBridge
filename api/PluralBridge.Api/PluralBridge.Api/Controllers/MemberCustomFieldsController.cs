// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Security.Claims;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;

namespace PluralBridge.Api.Controllers;

public sealed record MemberCustomField(Guid CustomFieldId, string FieldName, string? Description,
    int? Rank, DateTime CreatedAtUtc, DateTime? UpdatedAtUtc);
public sealed record MemberCustomFieldsResponse(IReadOnlyList<MemberCustomField> CustomFields);
public sealed record MemberCustomFieldResponse(MemberCustomField CustomField);
public sealed record MemberCustomFieldSaveRequest(string? AnchorObjectType, Guid AnchorObjectId,
    string? AnchorName, string? Branch, string? FieldName, string? Description);
public sealed record MemberCustomFieldDeleteRequest(string? AnchorObjectType, Guid AnchorObjectId,
    string? AnchorName, string? Branch);

internal sealed record MemberCustomFieldAnchor(string ObjectType, Guid ObjectId, string Name, string Branch);
internal sealed class MemberCustomFieldException(int status, string message) : Exception(message)
{
    internal int Status { get; } = status;
}
internal interface IMemberCustomFieldGateway
{
    Task<IReadOnlyList<MemberCustomField>> ReadAsync(ClaimsPrincipal user, Guid memberId,
        MemberCustomFieldAnchor anchor, CancellationToken cancellationToken);
    Task<MemberCustomField> SaveAsync(ClaimsPrincipal user, Guid memberId, MemberCustomFieldAnchor anchor,
        string operation, Guid? fieldId, string? fieldName, string? description, CancellationToken cancellationToken);
}

[ApiController]
[Authorize]
[Route("api/me/members/{memberId:guid}/custom-fields")]
[ResponseCache(NoStore = true, Location = ResponseCacheLocation.None)]
public sealed class MemberCustomFieldsController : ControllerBase
{
    private readonly IMemberCustomFieldGateway gateway;
    private readonly ILogger<MemberCustomFieldsController> logger;

    public MemberCustomFieldsController(IConfiguration configuration, ILogger<MemberCustomFieldsController> logger)
        : this(new SqlMemberCustomFieldGateway(configuration), logger) { }

    internal MemberCustomFieldsController(IMemberCustomFieldGateway gateway, ILogger<MemberCustomFieldsController> logger)
    {
        this.gateway = gateway;
        this.logger = logger;
    }

    [HttpGet]
    public async Task<IActionResult> Get(Guid memberId, [FromQuery] string? anchorObjectType,
        [FromQuery] Guid anchorObjectId, [FromQuery] string? anchorName, [FromQuery] string? branch,
        CancellationToken cancellationToken)
    {
        if (!HasIdentity()) return Unauthorized(new { error = "The signed-in account is unavailable." });
        if (memberId == Guid.Empty) return BadRequest(new { error = "A member ID is required." });
        if (!TryAnchor(anchorObjectType, anchorObjectId, anchorName, branch, out var anchor))
            return BadRequest(new { error = "A valid selected anchor and branch are required." });
        return await Execute(async () => Ok(new MemberCustomFieldsResponse(
            await gateway.ReadAsync(User, memberId, anchor!, cancellationToken))), cancellationToken);
    }

    [HttpPost]
    public Task<IActionResult> Create(Guid memberId, [FromBody] MemberCustomFieldSaveRequest? request,
        CancellationToken cancellationToken) => Save(memberId, null, "add", request, cancellationToken);

    [HttpPut("{fieldId:guid}")]
    public Task<IActionResult> Update(Guid memberId, Guid fieldId, [FromBody] MemberCustomFieldSaveRequest? request,
        CancellationToken cancellationToken) => Save(memberId, fieldId, "update", request, cancellationToken);

    [HttpDelete("{fieldId:guid}")]
    public async Task<IActionResult> Delete(Guid memberId, Guid fieldId, [FromBody] MemberCustomFieldDeleteRequest? request,
        CancellationToken cancellationToken)
    {
        if (!HasIdentity()) return Unauthorized(new { error = "The signed-in account is unavailable." });
        if (memberId == Guid.Empty || fieldId == Guid.Empty || request is null)
            return BadRequest(new { error = "A valid member, field and deletion request are required." });
        if (!TryAnchor(request.AnchorObjectType, request.AnchorObjectId, request.AnchorName, request.Branch, out var anchor))
            return BadRequest(new { error = "A valid selected anchor and branch are required." });
        return await Execute(async () =>
        {
            await gateway.SaveAsync(User, memberId, anchor!, "delete", fieldId, null, null, cancellationToken);
            return NoContent();
        }, cancellationToken);
    }

    private async Task<IActionResult> Save(Guid memberId, Guid? fieldId, string operation,
        MemberCustomFieldSaveRequest? request, CancellationToken cancellationToken)
    {
        if (!HasIdentity()) return Unauthorized(new { error = "The signed-in account is unavailable." });
        if (memberId == Guid.Empty || fieldId == Guid.Empty || request is null)
            return BadRequest(new { error = "A valid member and custom field request are required." });
        if (!TryAnchor(request.AnchorObjectType, request.AnchorObjectId, request.AnchorName, request.Branch, out var anchor))
            return BadRequest(new { error = "A valid selected anchor and branch are required." });
        var fieldName = request.FieldName?.Trim(' ');
        if (string.IsNullOrWhiteSpace(fieldName) || fieldName.Length > 510 ||
            HasLineBreak(fieldName) || fieldName.Contains('\t') || HasLineBreak(request.Description))
            return BadRequest(new { error = "A field name of 1–510 characters and a single-line value are required." });
        return await Execute(async () =>
        {
            var field = await gateway.SaveAsync(User, memberId, anchor!, operation, fieldId,
                fieldName, request.Description, cancellationToken);
            return operation == "add" ? StatusCode(201, new MemberCustomFieldResponse(field))
                : Ok(new MemberCustomFieldResponse(field));
        }, cancellationToken);
    }

    private bool HasIdentity() => User.Identity?.IsAuthenticated == true &&
        Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var id) && id != Guid.Empty;

    private static bool HasLineBreak(string? value) => value?.IndexOfAny(new[] { '\r', '\n', '\u0085', '\u2028', '\u2029' }) >= 0;

    internal static bool TryAnchor(string? type, Guid id, string? name, string? branch, out MemberCustomFieldAnchor? anchor)
    {
        anchor = null;
        if (type is not ("system" or "group" or "place") || id == Guid.Empty ||
            string.IsNullOrWhiteSpace(name) || name.Length > 510 ||
            !AnchorWriteAuthorization.TryReadBranch(branch, type, id, out _)) return false;
        anchor = new(type, id, name, branch!);
        return true;
    }

    internal static int SqlErrorStatus(int number) => number switch
    {
        AnchorMemberProfileSave.MemberMissing => 404,
        >= 51011 and <= 51016 => 403,
        AnchorMemberProfileSave.InvalidBranch => 403,
        _ => 500
    };

    private async Task<IActionResult> Execute(Func<Task<IActionResult>> action, CancellationToken cancellationToken)
    {
        try { return await action(); }
        catch (MemberCustomFieldException exception) { return StatusCode(exception.Status, new { error = exception.Message }); }
        catch (SqlException exception) when (!cancellationToken.IsCancellationRequested)
        {
            var status = SqlErrorStatus(exception.Number);
            logger.LogWarning("Member custom fields request failed with SQL error {SqlErrorNumber}.", exception.Number);
            return StatusCode(status, new { error = status == 403 ? "Access to this member on the selected branch was denied."
                : status == 404 ? "The member was not found." : "Member custom fields could not be loaded or saved." });
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            logger.LogWarning("Member custom fields request failed ({FailureType}).", exception.GetType().Name);
            return StatusCode(500, new { error = "Member custom fields could not be loaded or saved." });
        }
    }
}
