// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Anchors;

namespace PluralBridge.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me/anchors")]
public sealed class AnchorCreationController(IAnchorCreationGateway gateway, ILogger<AnchorCreationController> logger) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Create(AnchorCreationRequest? request,CancellationToken token)
    {
        Response.Headers["Cache-Control"]="no-store";
        var error=AnchorCreationValidation.Validate(request);
        if (error is not null) return BadRequest(new { error });
        try
        {
            var receipt=await gateway.CreateAsync(User,request!,token);
            return StatusCode(StatusCodes.Status201Created,receipt);
        }
        catch (OperationCanceledException) { throw; }
        catch (AnchorCreationException exception) { return StatusCode(exception.Status,new { error=exception.Message }); }
        catch (SqlException exception) when (!token.IsCancellationRequested)
        {
            var status=exception.Number switch
            {
                50000 => 400, 51401 => 401, 51014 or 51021 => 403, 1205 => 409, _ => 500
            };
            logger.LogWarning("Anchor creation failed with SQL {SqlErrorNumber}; TraceId={TraceId}.",exception.Number,HttpContext.TraceIdentifier);
            return StatusCode(status,new { error=status switch
            {
                400 => "The anchor or destination is invalid.",
                401 => "The signed-in account is unavailable.",
                403 => "You do not have the required access on the selected account placement branch.",
                409 => "Another save conflicted. Reload the map before retrying.",
                _ => "The anchor could not be created."
            } });
        }
        catch (Exception exception) when (!token.IsCancellationRequested)
        {
            logger.LogWarning("Anchor creation failed ({FailureType}); TraceId={TraceId}.",exception.GetType().Name,HttpContext.TraceIdentifier);
            return StatusCode(500,new { error="The anchor could not be created." });
        }
    }
}
