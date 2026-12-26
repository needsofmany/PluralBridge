// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using PluralBridge.Api.Account;
using System.Security.Claims;

namespace PluralBridge.Api.Controllers;

[ApiController]
[Route(Globals.accountRouteRoot)]
public sealed class AccountController(IAccountService accountService) : ControllerBase
{
	[AllowAnonymous]
	[HttpPost(Globals.registerEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> Register(
		[FromBody] RegisterAccountRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.RegisterAsync(request, cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	/// <summary>
	/// Returns the next screen. Registration is only the next step; this action does not create the account.
	/// It does not sign the caller in or send mail.
	/// There is no rate limit on this route yet. That limit belongs with the later Turnstile review.
	/// </summary>
	[AllowAnonymous]
	[HttpPost(Globals.continueLoginEndpointSegment)]
	public async Task<ActionResult<LoginContinuationResponse>> Continue(
		[FromBody] LoginContinuationRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.ContinueLoginAsync(request, cancellationToken);
		var body = result.Value ?? new LoginContinuationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message,
			null);
		if (!result.Succeeded)
		{
			return BadRequest(body);
		}

		return Ok(body);
	}

	/// <summary>
	/// Sends a replacement registration code when the pending account is past the cooldown.
	/// This action does not sign the caller in.
	/// </summary>
	[AllowAnonymous]
	[HttpPost(Globals.resendRegistrationCodeEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> ResendRegistrationCode(
		[FromBody] ResendRegistrationCodeRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.ResendRegistrationCodeAsync(request, cancellationToken);
		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		return BadRequest(new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message));
	}

	[AllowAnonymous]
	[HttpPost(Globals.verifyRegistrationEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> VerifyRegistration(
		[FromBody] VerifyRegistrationRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.VerifyRegistrationAsync(request, cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	[AllowAnonymous]
	[HttpPost(Globals.loginEndpointSegment)]
	public async Task<ActionResult<LoginResponse>> Login(
		[FromBody] LoginRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.LoginAsync(request, cancellationToken);

		if (result is
			{
				Succeeded: true,
				Value: { Account: not null } loginResponse
			})
		{
			var claims = new List<Claim>
			{
				new(
					ClaimTypes.NameIdentifier,
					loginResponse.Account.AccountId.ToString()),
				new(
					ClaimTypes.Name,
					loginResponse.Account.Username),
				new(
					AccountSessionClaims.SessionId,
					loginResponse.SessionId.ToString("D"))
			};

			var identity = new ClaimsIdentity(
				claims,
				CookieAuthenticationDefaults.AuthenticationScheme);

			var principal = new ClaimsPrincipal(identity);

			await HttpContext.SignInAsync(
				CookieAuthenticationDefaults.AuthenticationScheme,
				principal);

			return Ok(loginResponse);
		}

		var response = new LoginResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message,
			null);

		return BadRequest(response);
	}

	[AllowAnonymous]
	[HttpPost(Globals.forgotUsernameEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> ForgotUsername(
		[FromBody] ForgotUsernameRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.ForgotUsernameAsync(request, cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	[AllowAnonymous]
	[HttpPost(Globals.forgotPasswordEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> ForgotPassword(
		[FromBody] ForgotPasswordRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.ForgotPasswordAsync(request, cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	[AllowAnonymous]
	[HttpPost(Globals.resetPasswordEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> ResetPassword(
		[FromBody] ResetPasswordRequest request,
		CancellationToken cancellationToken)
	{
		var result = await accountService.ResetPasswordAsync(request, cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	[Authorize]
	[HttpPost(Globals.sessionHeartbeatEndpointSegment)]
	public async Task<IActionResult> Heartbeat(
		[FromServices] IConfiguration configuration,
		CancellationToken cancellationToken)
	{
		if (!Guid.TryParse(User.FindFirstValue(AccountSessionClaims.SessionId), out var sessionId)
			|| sessionId == Guid.Empty)
		{
			return Unauthorized();
		}

		await AccountSessionPersistence.UpdateActivityAsync(configuration, sessionId, cancellationToken);
		return NoContent();
	}

	[Authorize]
	[HttpGet(Globals.securityEndpointSegment)]
	public async Task<ActionResult<AccountSecurityResponse>> ReadSecurity(
		[FromServices] IConfiguration configuration,
		CancellationToken cancellationToken)
	{
		if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var accountId)
			|| accountId == Guid.Empty
			|| !Guid.TryParse(User.FindFirstValue(AccountSessionClaims.SessionId), out var sessionId)
			|| sessionId == Guid.Empty)
		{
			return Unauthorized();
		}

		var security = await AccountSecurityReader.ReadAsync(configuration, accountId, sessionId, cancellationToken);
		if (security is null)
		{
			return Unauthorized();
		}

		return Ok(security);
	}

	[Authorize]
	[HttpGet(Globals.securityLoginEventsEndpointSegment)]
	public async Task<ActionResult<AccountLoginEventsResponse>> ReadLoginEvents(
		[FromServices] IConfiguration configuration,
		CancellationToken cancellationToken,
		[FromQuery] int page = 0,
		[FromQuery] int pageSize = 20,
		[FromQuery] bool descending = true)
	{
		if (!Guid.TryParse(User.FindFirstValue(ClaimTypes.NameIdentifier), out var accountId) || accountId == Guid.Empty)
			return Unauthorized();

		if (!AccountLoginEventsReader.IsValidPage(page, pageSize))
			return BadRequest();

		return Ok(await AccountLoginEventsReader.ReadAsync(configuration, accountId, page, pageSize, descending, cancellationToken));
	}

	[Authorize]
	[HttpPost(Globals.changePasswordEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> ChangePassword(
		[FromBody] ChangePasswordRequest request,
		CancellationToken cancellationToken)
	{
		var accountIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);

		if (!Guid.TryParse(accountIdValue, out var actorAccountId))
		{
			var unauthorizedResponse = new AccountOperationResponse(
				false,
				AccountOutcomes.Denied,
				AccountReasonCodes.SessionRequired,
				Globals.authenticationRequired);

			return Unauthorized(unauthorizedResponse);
		}

		var result = await accountService.ChangePasswordAsync(
			actorAccountId,
			request,
			cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	[Authorize]
	[HttpPut(Globals.profileEndpointSegment)]
	public async Task<ActionResult<AccountResponse>> UpdateProfile(
		[FromBody] UpdateAccountProfileRequest request,
		CancellationToken cancellationToken)
	{
		var accountIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);

		if (!Guid.TryParse(accountIdValue, out var actorAccountId))
		{
			var unauthorizedResponse = new AccountOperationResponse(
				false,
				AccountOutcomes.Denied,
				AccountReasonCodes.SessionRequired,
				Globals.authenticationRequired);

			return Unauthorized(unauthorizedResponse);
		}

		var result = await accountService.UpdateProfileAsync(
			actorAccountId,
			request,
			cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	[Authorize]
	[HttpPut(Globals.contactEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> UpdateContact(
		[FromBody] UpdateAccountContactRequest request,
		CancellationToken cancellationToken)
	{
		var accountIdValue = User.FindFirstValue(ClaimTypes.NameIdentifier);

		if (!Guid.TryParse(accountIdValue, out var actorAccountId))
		{
			var unauthorizedResponse = new AccountOperationResponse(
				false,
				AccountOutcomes.Denied,
				AccountReasonCodes.SessionRequired,
				Globals.authenticationRequired);

			return Unauthorized(unauthorizedResponse);
		}

		var result = await accountService.UpdateContactAsync(
			actorAccountId,
			request,
			cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}

	[Authorize]
	[HttpPost(Globals.verifyContactEndpointSegment)]
	public async Task<ActionResult<AccountOperationResponse>> VerifyContact(
		[FromBody] VerifyAccountContactRequest request,
		CancellationToken cancellationToken)
	{
		var accountIdValue =
			User.FindFirstValue(ClaimTypes.NameIdentifier);

		if (!Guid.TryParse(
			    accountIdValue,
			    out var actorAccountId))
		{
			var unauthorizedResponse =
				new AccountOperationResponse(
					false,
					AccountOutcomes.Denied,
					AccountReasonCodes.SessionRequired,
					Globals.authenticationRequired);

			return Unauthorized(unauthorizedResponse);
		}

		var result = await accountService.VerifyContactAsync(
			actorAccountId,
			request,
			cancellationToken);

		if (result is { Succeeded: true, Value: not null })
		{
			return Ok(result.Value);
		}

		var response = new AccountOperationResponse(
			false,
			result.Outcome,
			result.ReasonCode,
			result.Message);

		return BadRequest(response);
	}
}
