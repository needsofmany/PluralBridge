// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Notes;

namespace PluralBridge.Api.Controllers;

/// <summary>Reads and writes member-owned Notes through the selected anchor's existing access boundary.</summary>
[ApiController]
[Authorize]
[Route("api/me/members/{memberId:guid}/notes")]
public sealed class MemberNotesController(IMemberNotesGateway gateway, ILogger<MemberNotesController> logger) : ControllerBase
{
    [HttpGet]
    public async Task<IActionResult> Get(Guid memberId, [FromQuery] string? anchorObjectType, [FromQuery] Guid anchorObjectId,
        [FromQuery] string? anchorName, [FromQuery] string? branch, CancellationToken cancellationToken)
    {
        if (memberId == Guid.Empty) return BadRequest(new { error = "Member ID is required." });
        if (!MemberNotesValidation.TryAnchor(anchorObjectType, anchorObjectId, anchorName, branch, out var anchor, out var error))
            return BadRequest(new { error });
        return await Execute(async () => Ok(new { notes = await gateway.ReadAsync(User, memberId, anchor!, cancellationToken) }), cancellationToken);
    }
    [HttpPost]
    public Task<IActionResult> Create(Guid memberId, MemberNoteSaveRequest? request, CancellationToken cancellationToken)
        => Save(memberId, null, request, cancellationToken);
    [HttpPut("{noteId:guid}")]
    public Task<IActionResult> Update(Guid memberId, Guid noteId, MemberNoteSaveRequest? request, CancellationToken cancellationToken)
        => Save(memberId, noteId, request, cancellationToken);

    [HttpDelete("{noteId:guid}")]
    public async Task<IActionResult> Delete(Guid memberId, Guid noteId, [FromBody] MemberNoteDeleteRequest? request,
        CancellationToken cancellationToken)
    {
        if (memberId == Guid.Empty || noteId == Guid.Empty) return BadRequest(new { error = "A valid member and note ID are required." });
        var error = MemberNotesValidation.DeleteError(request);
        if (error is not null) return BadRequest(new { error });
        if (!MemberNotesValidation.TryAnchor(request!.AnchorObjectType, request.AnchorObjectId, request.AnchorName,
            request.Branch, out var anchor, out error))
            return BadRequest(new { error });
        return await Execute(async () =>
        {
            await gateway.DeleteAsync(User, memberId, noteId, anchor!, request.ExpectedRevision!, cancellationToken);
            return NoContent();
        }, cancellationToken, "The note could not be deleted.");
    }

    private async Task<IActionResult> Save(Guid memberId, Guid? noteId, MemberNoteSaveRequest? request, CancellationToken cancellationToken)
    {
        if (memberId == Guid.Empty || noteId == Guid.Empty) return BadRequest(new { error = "A valid member and note ID are required." });
        var error = MemberNotesValidation.SaveError(request, noteId);
        if (error is not null) return BadRequest(new { error });
        if (!MemberNotesValidation.TryAnchor(request!.AnchorObjectType, request.AnchorObjectId, request.AnchorName, request.Branch, out var anchor, out error))
            return BadRequest(new { error });
        return await Execute(async () => Ok(new { note = await gateway.SaveAsync(User, memberId, noteId, anchor!,
            request.Title!.Trim(), request.Body!, request.ExpectedRevision, cancellationToken) }), cancellationToken);
    }
    private async Task<IActionResult> Execute(Func<Task<IActionResult>> action, CancellationToken cancellationToken,
        string failureMessage = "Notes could not be loaded or saved.")
    {
        try { return await action(); }
        catch (MemberNotesException exception) { return StatusCode(exception.Status, new { error = exception.Message }); }
        catch (SqlException exception) when (!cancellationToken.IsCancellationRequested)
        {
            var status = exception.Number switch { 51015 => 404, >= 51011 and <= 51016 => 403, 51021 => 403, _ => 500 };
            logger.LogWarning("Member Notes request failed with SQL error {SqlErrorNumber}.", exception.Number);
            return StatusCode(status, new { error = status == 403 ? "You do not have access to this member's notes on the selected branch."
                : status == 404 ? "The member was not found." : failureMessage });
        }
        catch (Exception exception) when (!cancellationToken.IsCancellationRequested)
        {
            // The body/title are private; only the exception type is recorded.
            logger.LogWarning("Member Notes request failed ({FailureType}).", exception.GetType().Name);
            return StatusCode(500, new { error = failureMessage });
        }
    }
}
