// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Anchors;

namespace PluralBridge.Api.Controllers;

[ApiController]
[Authorize]
[Route("api/me/anchors/edit/read")]
public sealed class AnchorEditReadController(IAnchorEditReadGateway gateway,ILogger<AnchorEditReadController> logger) : ControllerBase
{
    [HttpPost]
    public async Task<IActionResult> Read(AnchorEditReadRequest? request,CancellationToken token)
    {
        Response.Headers["Cache-Control"]="no-store";
        if (!AnchorEditReadValidation.TryGetParent(request,out _))
            return BadRequest(new {error="Invalid anchor occurrence."});
        try { return Ok(await gateway.ReadAsync(User,request!,token)); }
        catch (OperationCanceledException) { throw; }
        catch (AnchorEditReadException e) { return StatusCode(e.Status,new {error=e.Message}); }
        catch (SqlException e) when (!token.IsCancellationRequested)
        {
            var status=e.Number switch {51014 or 51021=>403,51401=>401,50000=>400,_=>500};
            logger.LogWarning("Anchor edit read failed with SQL {SqlErrorNumber}; TraceId={TraceId}.",e.Number,HttpContext.TraceIdentifier);
            return StatusCode(status,new {error=status==403?"You do not have edit access on this anchor branch.":"The anchor could not be loaded."});
        }
        catch (Exception e) when (!token.IsCancellationRequested)
        {
            logger.LogWarning("Anchor edit read failed ({FailureType}); TraceId={TraceId}.",e.GetType().Name,HttpContext.TraceIdentifier);
            return StatusCode(500,new {error="The anchor could not be loaded."});
        }
    }
}
