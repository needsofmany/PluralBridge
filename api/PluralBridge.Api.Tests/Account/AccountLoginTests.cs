// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Options;
using Microsoft.Data.SqlClient;
using PluralBridge.Api.Account;

namespace PluralBridge.Api.Tests.Account;

[Collection(AccountTestGlobals.Collections.AccountDatabase)]
public sealed class AccountLoginTests
{
	[Fact]
	public async Task Login_ValidCredentials_ReturnsSuccess()
	{
		var testId = Guid.NewGuid().ToString("N");
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}login_valid_{testId}";
		var email = $"{username}@{AccountTestGlobals.TestAccounts.EmailDomain}";
		const string displayName = $"{AccountTestGlobals.TestAccounts.DisplayNamePrefix}Login Valid";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });

			var registerRequest = new RegisterAccountRequest(
				username,
				email,
				displayName,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var registerResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Register,
				registerRequest);

			Assert.True(registerResponse.IsSuccessStatusCode, await registerResponse.Content.ReadAsStringAsync());

			var account = await AccountTestDatabase.ReadAccountStateAsync(username);
			var accountId = account?.AccountId ?? throw new InvalidOperationException("Runtime test account was not created.");

			await AccountTestDatabase.ActivateRuntimeTestAccountAsync(accountId);

			var loginRequest = new LoginRequest(
				username,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var loginResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Login,
				loginRequest);

			Assert.True(loginResponse.IsSuccessStatusCode, await loginResponse.Content.ReadAsStringAsync());

			var firstSessionId = ReadSessionId(factory.Services, loginResponse);
			var secondLogin = await client.PostAsJsonAsync(AccountTestGlobals.Routes.Login, loginRequest);
			Assert.True(secondLogin.IsSuccessStatusCode, await secondLogin.Content.ReadAsStringAsync());
			var secondSessionId = ReadSessionId(factory.Services, secondLogin);
			Assert.NotEqual(firstSessionId, secondSessionId);
			await AssertLoginAuditSessionsAsync(accountId, AccountAuditEvents.LoginSucceeded, firstSessionId, secondSessionId);
			var securityResponse = await client.GetAsync("/api/account/security");
			Assert.True(securityResponse.IsSuccessStatusCode, await securityResponse.Content.ReadAsStringAsync());
			var security = await securityResponse.Content.ReadFromJsonAsync<AccountSecurityResponse>();
			Assert.NotNull(security);
			Assert.Equal(email, security.Email);
			Assert.True(security.IsEmailVerified);
			Assert.False(security.IsLocked);
			Assert.Equal(secondSessionId, security.Session.SessionId);
			Assert.True(security.Session.IsCurrentSession);
			using var historyAnonymousClient = factory.CreateClient(new WebApplicationFactoryClientOptions { AllowAutoRedirect = false });
			var anonymousHistory = await historyAnonymousClient.GetAsync("/api/account/security/login-events");
			Assert.Equal(HttpStatusCode.Unauthorized, anonymousHistory.StatusCode);
			var rejectedLogin = await historyAnonymousClient.PostAsJsonAsync(AccountTestGlobals.Routes.Login,
				new LoginRequest(username, "WrongRuntimeTestPassword001!"));
			Assert.False(rejectedLogin.IsSuccessStatusCode);
			await AssertLoginAuditSessionsAsync(accountId, AccountAuditEvents.LoginRejected, (Guid?)null);
			var historyResponse = await client.GetAsync("/api/account/security/login-events?page=0&pageSize=5&descending=true&accountId=" + Guid.NewGuid());
			Assert.True(historyResponse.IsSuccessStatusCode, await historyResponse.Content.ReadAsStringAsync());
			var history = await historyResponse.Content.ReadFromJsonAsync<AccountLoginEventsResponse>();
			Assert.NotNull(history);
			Assert.Equal(3L, history.TotalCount);
			Assert.Equal(5, history.PageSize);
			Assert.True(history.Descending);
			Assert.Collection(history.Events,
				loginEvent => { Assert.False(loginEvent.Successful); Assert.Null(loginEvent.IpAddress); Assert.Null(loginEvent.CountryCode); },
				loginEvent => Assert.True(loginEvent.Successful),
				loginEvent => Assert.True(loginEvent.Successful));
			var invalidHistory = await client.GetAsync("/api/account/security/login-events?page=0&pageSize=100");
			Assert.Equal(HttpStatusCode.BadRequest, invalidHistory.StatusCode);
			await AssertLogoutAsync(client, accountId, secondSessionId);
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	[Fact]
	public async Task Login_InvalidPassword_IsRejected()
	{
		var testId = Guid.NewGuid().ToString("N");
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}login_invalid_password_{testId}";
		var email = $"{username}@{AccountTestGlobals.TestAccounts.EmailDomain}";
		const string displayName = $"{AccountTestGlobals.TestAccounts.DisplayNamePrefix}Login Invalid Password";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient();

			var registerRequest = new RegisterAccountRequest(
				username,
				email,
				displayName,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var registerResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Register,
				registerRequest);

			Assert.True(registerResponse.IsSuccessStatusCode, await registerResponse.Content.ReadAsStringAsync());

			var account = await AccountTestDatabase.ReadAccountStateAsync(username);
			var accountId = account?.AccountId ?? throw new InvalidOperationException("Runtime test account was not created.");

			await AccountTestDatabase.ActivateRuntimeTestAccountAsync(accountId);

			var loginRequest = new LoginRequest(
				username,
				"WrongRuntimeTestPassword001!");

			var loginResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Login,
				loginRequest);

			Assert.False(loginResponse.IsSuccessStatusCode);

			Assert.False(loginResponse.Headers.TryGetValues("Set-Cookie", out var rejectedCookies)
				&& rejectedCookies.Any(value => value.StartsWith("PluralBridgeProofAuth=", StringComparison.Ordinal)));
			await AssertLoginAuditSessionsAsync(accountId, AccountAuditEvents.LoginRejected, (Guid?)null);
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	[Fact]
	public async Task Login_PendingEmailVerification_IsRejected()
	{
		var testId = Guid.NewGuid().ToString("N");
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}login_pending_{testId}";
		var email = $"{username}@{AccountTestGlobals.TestAccounts.EmailDomain}";
		var displayName = $"{AccountTestGlobals.TestAccounts.DisplayNamePrefix}Login Pending";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient();

			var registerRequest = new RegisterAccountRequest(
				username,
				email,
				displayName,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var registerResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Register,
				registerRequest);

			Assert.True(registerResponse.IsSuccessStatusCode, await registerResponse.Content.ReadAsStringAsync());

			var account = await AccountTestDatabase.ReadAccountStateAsync(username);
			var accountId = account?.AccountId ?? throw new InvalidOperationException("Runtime test account was not created.");

			var loginRequest = new LoginRequest(
				username,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var loginResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Login,
				loginRequest);

			Assert.False(loginResponse.IsSuccessStatusCode);

			var stillPendingAccount = await AccountTestDatabase.ReadAccountStateAsync(username);
			var pendingAccount = stillPendingAccount ?? throw new InvalidOperationException("Runtime test account was not found.");

			Assert.Equal(accountId, pendingAccount.AccountId);
			Assert.Equal(2, pendingAccount.AccountStatusId);
			Assert.False(pendingAccount.IsEmailVerified);
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	[Fact]
	public async Task Login_ValidEmailCredentials_ReturnsSuccess()
	{
		var testId = Guid.NewGuid().ToString("N");
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}login_email_valid_{testId}";
		var email = $"{username}@{AccountTestGlobals.TestAccounts.EmailDomain}";
		var displayName = $"{AccountTestGlobals.TestAccounts.DisplayNamePrefix}Login Email Valid";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient();

			var registerRequest = new RegisterAccountRequest(
				username,
				email,
				displayName,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var registerResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Register,
				registerRequest);

			Assert.True(registerResponse.IsSuccessStatusCode, await registerResponse.Content.ReadAsStringAsync());

			var account = await AccountTestDatabase.ReadAccountStateAsync(username);
			var accountId = account?.AccountId ?? throw new InvalidOperationException("Runtime test account was not created.");

			await AccountTestDatabase.ActivateRuntimeTestAccountAsync(accountId);

			var loginRequest = new LoginRequest(
				email,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var loginResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Login,
				loginRequest);

			Assert.True(loginResponse.IsSuccessStatusCode, await loginResponse.Content.ReadAsStringAsync());
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	[Fact]
	public async Task Login_UnknownAccount_IsRejected()
	{
		var testId = Guid.NewGuid().ToString("N");
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}login_unknown_{testId}";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient();

			var loginRequest = new LoginRequest(
				username,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var loginResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Login,
				loginRequest);

			Assert.False(loginResponse.IsSuccessStatusCode);

			var accountCount = await AccountTestDatabase.CountAccountsByNormalizedUsernameAsync(username.ToUpperInvariant());

			Assert.Equal(0, accountCount);
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	[Fact]
	public async Task Login_InvalidRequest_IsRejected()
	{
		var testId = Guid.NewGuid().ToString("N");
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}login_invalid_request_{testId}";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient();

			var loginRequest = new LoginRequest(
				username,
				string.Empty);

			var loginResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Login,
				loginRequest);

			Assert.False(loginResponse.IsSuccessStatusCode);

			var accountCount = await AccountTestDatabase.CountAccountsByNormalizedUsernameAsync(username.ToUpperInvariant());

			Assert.Equal(0, accountCount);
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	[Fact]
	public async Task Login_ValidCredentials_UpdatesLastLogin()
	{
		var testId = Guid.NewGuid().ToString("N");
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}login_updates_last_login_{testId}";
		var email = $"{username}@{AccountTestGlobals.TestAccounts.EmailDomain}";
		var displayName = $"{AccountTestGlobals.TestAccounts.DisplayNamePrefix}Login Updates Last Login";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient();

			var registerRequest = new RegisterAccountRequest(
				username,
				email,
				displayName,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var registerResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Register,
				registerRequest);

			Assert.True(registerResponse.IsSuccessStatusCode, await registerResponse.Content.ReadAsStringAsync());

			var account = await AccountTestDatabase.ReadAccountStateAsync(username);
			var accountId = account?.AccountId ?? throw new InvalidOperationException("Runtime test account was not created.");

			await AccountTestDatabase.ActivateRuntimeTestAccountAsync(accountId);

			var beforeLogin = await AccountTestDatabase.ReadLastLoginAtUtcAsync(accountId);

			Assert.Null(beforeLogin);

			var loginRequest = new LoginRequest(
				username,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var loginResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Login,
				loginRequest);

			Assert.True(loginResponse.IsSuccessStatusCode, await loginResponse.Content.ReadAsStringAsync());

			var afterLogin = await AccountTestDatabase.ReadLastLoginAtUtcAsync(accountId);

			Assert.NotNull(afterLogin);
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	[Fact]
	public async Task HtmlLogin_ValidCredentials_ResolvesAccountThroughApiMe()
	{
		var testId = Guid.NewGuid().ToString(AccountTestGlobals.Formats.CompactGuid);
		var username = $"{AccountTestGlobals.TestAccounts.UsernamePrefix}{AccountTestGlobals.TestAccounts.HtmlLoginUsernameSegment}{testId}";
		var email = $"{username}@{AccountTestGlobals.TestAccounts.EmailDomain}";
		var systemName = $"{AccountTestGlobals.TestAccounts.HtmlLoginSystemNamePrefix}{testId}";
		var memberDisplayName = $"{AccountTestGlobals.TestAccounts.HtmlLoginMemberDisplayNamePrefix}{testId}";

		await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();

		try
		{
			await using var factory = AccountTestHost.CreateFactory();

			using var client = factory.CreateClient(
				new WebApplicationFactoryClientOptions
				{
					AllowAutoRedirect = false
				});

			var registerRequest = new RegisterAccountRequest(
				username,
				email,
				AccountTestGlobals.TestAccounts.HtmlLoginDisplayName,
				AccountTestGlobals.TestAccounts.DefaultPassword);

			var registerResponse = await client.PostAsJsonAsync(
				AccountTestGlobals.Routes.Register,
				registerRequest);

			Assert.True(
				registerResponse.IsSuccessStatusCode,
				await registerResponse.Content.ReadAsStringAsync());

			var accountState =
				await AccountTestDatabase.ReadAccountStateAsync(username)
				?? throw new InvalidOperationException(
					TestGlobals.Diagnostics.RuntimeTestAccountWasNotCreated);

			await AccountTestDatabase.ActivateRuntimeTestAccountAsync(
				accountState.AccountId);

			await AccountTestDatabase.CreateRuntimeAccessFixtureAsync(
				accountState.AccountId,
				systemName,
				memberDisplayName);

			using var loginForm = new FormUrlEncodedContent(
				new Dictionary<string, string>
				{
					[AccountTestGlobals.FormFields.UserName] = username,
					[AccountTestGlobals.FormFields.Password] = AccountTestGlobals.TestAccounts.DefaultPassword
				});

			var loginResponse = await client.PostAsync(
				AccountTestGlobals.Routes.HtmlLogin,
				loginForm);

			Assert.Equal(
				HttpStatusCode.Redirect,
				loginResponse.StatusCode);

			Assert.Equal(
				AccountTestGlobals.Routes.App,
				loginResponse.Headers.Location?.OriginalString);

			var sessionId = ReadSessionId(factory.Services, loginResponse);
			await AssertLoginAuditSessionsAsync(accountState.AccountId, AccountAuditEvents.LoginSucceeded, sessionId);

			var meResponse = await client.GetAsync(
				AccountTestGlobals.Routes.Me);

			var meResponseText = await meResponse.Content.ReadAsStringAsync();

			Assert.True(
				meResponse.IsSuccessStatusCode,
				meResponseText);

			var meResponseBody = JsonSerializer.Deserialize<MeResponse>(
				meResponseText,
				new JsonSerializerOptions(JsonSerializerDefaults.Web))
				?? throw new InvalidOperationException(
					AccountTestGlobals.Diagnostics.ResponseBodyWasNotReturned);

			Assert.Equal(
				accountState.AccountId,
				meResponseBody.CurrentAccount.AccountId);
			await AssertLogoutAsync(client, accountState.AccountId, sessionId);
		}
		finally
		{
			await AccountTestDatabase.CleanupRuntimeTestAccountsAsync();
		}
	}

	private static async Task AssertLogoutAsync(HttpClient client, Guid accountId, Guid sessionId)
	{
		using var logoutResponse = await client.PostAsync("/logout", null);
		Assert.Equal(HttpStatusCode.Redirect, logoutResponse.StatusCode);
		Assert.Equal(AccountTestGlobals.Routes.HtmlLogin, logoutResponse.Headers.Location?.OriginalString);
		await AssertLoginAuditSessionsAsync(accountId, AccountAuditEvents.LogoutSucceeded, sessionId);

		using var afterLogout = await client.GetAsync(AccountTestGlobals.Routes.Me);
		Assert.Equal(HttpStatusCode.Unauthorized, afterLogout.StatusCode);
	}

	private static async Task AssertLoginAuditSessionsAsync(Guid accountId, string eventName, params Guid?[] expectedSessions)
	{
		await using var connection = new SqlConnection(AccountTestDatabase.GetConnectionString());
		await connection.OpenAsync();
		const string sql = """
			SELECT SessionId
			FROM dbo.pb_account_audit_events
			WHERE ActorAccountId = @AccountId
			  AND TargetAccountId = @AccountId
			  AND EventName = @EventName;
			""";
		await using var command = new SqlCommand(sql, connection);
		command.Parameters.Add("@AccountId", System.Data.SqlDbType.UniqueIdentifier).Value = accountId;
		command.Parameters.Add("@EventName", System.Data.SqlDbType.NVarChar, 100).Value = eventName;
		await using var reader = await command.ExecuteReaderAsync();
		var actualSessions = new List<Guid?>();
		while (await reader.ReadAsync())
		{
			actualSessions.Add(reader.IsDBNull(0) ? null : reader.GetGuid(0));
		}
		Assert.Equal(expectedSessions.OrderBy(value => value).ToArray(), actualSessions.OrderBy(value => value).ToArray());
	}

	private static Guid ReadSessionId(IServiceProvider services, HttpResponseMessage response)
	{
		var options = services.GetRequiredService<IOptionsMonitor<CookieAuthenticationOptions>>()
			.Get(CookieAuthenticationDefaults.AuthenticationScheme);
		var cookiePrefix = options.Cookie.Name + "=";
		var header = Assert.Single(response.Headers.GetValues("Set-Cookie"),
			value => value.StartsWith(cookiePrefix, StringComparison.Ordinal));
		var protectedTicket = header.Split(';', 2)[0][cookiePrefix.Length..];
		var ticket = options.TicketDataFormat.Unprotect(protectedTicket);
		Assert.NotNull(ticket);
		var claim = Assert.Single(ticket.Principal.Claims, value => value.Type == "pb:session_id");
		Assert.True(Guid.TryParse(claim.Value, out var sessionId));
		Assert.NotEqual(Guid.Empty, sessionId);
		return sessionId;
	}

	private sealed record MeResponse(
		MeAccount CurrentAccount);

	private sealed record MeAccount(
		Guid AccountId);
}
