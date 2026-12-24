// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Relationships;

namespace PluralBridge.Api.Controllers;

/// <summary>Reads selections and saves source-owned relationship statements for the signed-in account.</summary>
[ApiController]
[Authorize]
[Route("api/me/relationships")]
public sealed class RelationshipsController(IRelationshipGateway gateway, ILogger<RelationshipsController> logger) : ControllerBase
{
    // POST reads carry two complete occurrence contexts without placing them in URL query strings.
    [HttpPost("myself/read")]
    public Task<IActionResult> ReadMyself(RelationshipMyselfReadRequest? request, CancellationToken token)
        => Execute(RelationshipValidation.EndpointError(request?.Source),
            async () => await gateway.ReadMyselfAsync(User, request!.Source!, token), token);
    [HttpPut("myself")]
    public Task<IActionResult> SaveMyself(RelationshipMyselfSaveRequest? request, CancellationToken token)
        => Execute(RelationshipValidation.MyselfSaveError(request),
            async () => await gateway.SaveMyselfAsync(User, request!, token), token);
    [HttpPost("other/read")]
    public Task<IActionResult> ReadOther(RelationshipOtherReadRequest? request, CancellationToken token)
        => Execute(RelationshipValidation.PairError(request?.Source, request?.Target),
            async () => await gateway.ReadOtherAsync(User, request!, token), token);
    [HttpPost("other/outgoing/read")]
    public Task<IActionResult> ReadOutgoing(RelationshipOutgoingReadRequest? request, CancellationToken token)
        => Execute(RelationshipValidation.OutgoingError(request),
            async () => await gateway.ReadOutgoingAsync(User, request!, token), token);
    [HttpPost("dialog/read")]
    public Task<IActionResult> ReadDialog(RelationshipDialogReadRequest? request, CancellationToken token)
        => Execute(RelationshipValidation.DialogError(request),
            async () => await gateway.ReadDialogAsync(User, request!, token), token);
    [HttpPut("dialog")]
    public Task<IActionResult> SaveDialog(RelationshipDialogSaveRequest? request, CancellationToken token)
        => Execute(RelationshipValidation.DialogSaveError(request),
            async () => await gateway.SaveDialogAsync(User, request!, token), token);
    [HttpPut("other")]
    public Task<IActionResult> SaveOther(RelationshipOtherSaveRequest? request, CancellationToken token)
        => Execute(RelationshipValidation.OtherSaveError(request),
            async () => await gateway.SaveOtherAsync(User, request!, token), token);

    private async Task<IActionResult> Execute(string? error, Func<Task<object>> operation, CancellationToken token)
    {
        if (error is not null) return BadRequest(new { error });
        try
        {
            Response.Headers["Cache-Control"] = "no-store";
            return Ok(new { selection = await operation() });
        }
        catch (OperationCanceledException) { throw; }
        catch (RelationshipException exception) { return StatusCode(exception.Status, new { error = exception.Message }); }
        catch (SqlException exception) when (!token.IsCancellationRequested)
        {
            var status = exception.Number switch
            {
                51100 => 400, 51101 or 51015 => 404, 51102 or 1205 => 409,
                >= 51011 and <= 51014 => 403, 51016 or 51021 => 403, _ => 500
            };
            logger.LogWarning("Relationship request failed with SQL {SqlErrorNumber}; TraceId={TraceId}.", exception.Number, HttpContext.TraceIdentifier);
            return StatusCode(status, new { error = status switch
            {
                400 => "The relationship state or policies are invalid.",
                403 => "You do not have the required access on the selected branch.",
                404 => "A relationship object was not found.",
                409 => "The relationship changed or another save conflicted. Reload before saving.",
                _ => "The relationship could not be loaded or saved."
            } });
        }
        catch (Exception exception) when (!token.IsCancellationRequested)
        {
            logger.LogWarning("Relationship request failed ({FailureType}); TraceId={TraceId}.", exception.GetType().Name, HttpContext.TraceIdentifier);
            return StatusCode(500, new { error = "The relationship could not be loaded or saved." });
        }
    }
}
