// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Anchors;

namespace PluralBridge.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me/anchors/edit")]
public sealed class AnchorEditSaveController(
    IAnchorEditSaveGateway gateway,
    ILogger<AnchorEditSaveController> logger) : ControllerBase
{
    [HttpPut]
    public async Task<IActionResult> Save(
        AnchorEditSaveRequest? request, CancellationToken token)
    {
        Response.Headers["Cache-Control"] = "no-store";

        var error = AnchorEditSaveValidation.Validate(request);
        if (error is not null) return BadRequest(new { error });

        try
        {
            return Ok(await gateway.SaveAsync(User, request!, token));
        }
        catch (OperationCanceledException) { throw; }
        catch (AnchorEditSaveException e)
        {
            return StatusCode(e.Status, new { error = e.Message });
        }
        catch (SqlException e) when (!token.IsCancellationRequested)
        {
            var status = e.Number switch
            {
                50000 => 400,
                51401 => 401,
                51014 or 51021 => 403,
                1205 => 409,
                _ => 500
            };

            logger.LogWarning(
                "Anchor edit save failed with SQL {SqlErrorNumber}; TraceId={TraceId}.",
                e.Number, HttpContext.TraceIdentifier);

            return StatusCode(status, new
            {
                error = status switch
                {
                    403 => "You do not have edit access on this anchor branch.",
                    409 => "Another save conflicted. Reload before retrying.",
                    _ => "The anchor could not be saved."
                }
            });
        }
    }
}