// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later

using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;
using Microsoft.Extensions.Options;
using PluralBridge.Api;
using PluralBridge.Api.Account;
using PluralBridge.Api.Controllers;
using PluralBridge.Api.Workspace;
using Serilog;
using Serilog.Events;
using System;
using System.Diagnostics;
using System.Security.Claims;
using static PluralBridge.Api.Controllers.AccessContextHelper;

try
{
var builder = WebApplication.CreateBuilder(args);

builder.Host.UseSerilog((context, services, loggerConfiguration) =>
{
	loggerConfiguration
		.MinimumLevel.Information()
		.MinimumLevel.Override("Microsoft", LogEventLevel.Warning)
		.MinimumLevel.Override("Microsoft.AspNetCore", LogEventLevel.Warning)
		.Enrich.FromLogContext()
		.WriteTo.Console(new PluralBridge.Api.Logging.PluralBridgeConsoleFormatter())
		.WriteTo.Debug(new PluralBridge.Api.Logging.PluralBridgeConsoleFormatter())
		.WriteTo.File(
			path: "logs/pb-api-.log",
			rollingInterval: RollingInterval.Day,
			retainedFileCountLimit: 14,
			shared: true);
});

// Add services to the container.
builder.Services.AddControllers();

builder.Services
	.AddAuthentication(CookieAuthenticationDefaults.AuthenticationScheme)
	.AddCookie(options =>
	{
		options.Cookie.Name = "PluralBridgeProofAuth";
		options.Cookie.Path = "/";
		options.Cookie.HttpOnly = true;
		options.Cookie.SameSite = SameSiteMode.Lax;
		options.Cookie.SecurePolicy = CookieSecurePolicy.SameAsRequest;
		options.LoginPath = Globals.browserLoginRoute;
		options.LogoutPath = Globals.browserLogoutRoute;
		options.AccessDeniedPath = Globals.browserLoginRoute;
		options.Events.OnSigningIn = AccountSessionPersistence.CreateAsync;
		options.Events.OnValidatePrincipal = AccountSessionPersistence.ValidateAsync;
		options.Events.OnRedirectToLogin = context =>
		{
			if (context.Request.Path.StartsWithSegments("/api"))
			{
				context.Response.StatusCode = StatusCodes.Status401Unauthorized;

				return Task.CompletedTask;
			}

			context.Response.Redirect(context.RedirectUri);

			return Task.CompletedTask;
		};
		options.Events.OnRedirectToAccessDenied = context =>
		{
			if (context.Request.Path.StartsWithSegments("/api"))
			{
				context.Response.StatusCode = StatusCodes.Status403Forbidden;

				return Task.CompletedTask;
			}

			context.Response.Redirect(context.RedirectUri);

			return Task.CompletedTask;
		};
	});

builder.Services.AddAuthorization();

// Learn more about configuring Swagger/OpenAPI at https://aka.ms/aspnetcore/swashbuckle
builder.Services.AddEndpointsApiExplorer();
builder.Services.AddSwaggerGen();
builder.Services.AddCors(options =>
{
	options.AddPolicy("Phase2BLocalBrowserProof", policy =>
	{
		policy.AllowAnyOrigin();
		policy.AllowAnyHeader();
		policy.AllowAnyMethod();
	});
});

builder.Services.AddScoped<IPasswordHasher, Pbkdf2PasswordHasher>();
builder.Services.AddScoped<IAccountAuditWriter, SqlAccountAuditWriter>();

var accountCodeDeliveryProvider = builder.Configuration["AccountCodeDelivery:Provider"];

if (StringComparer.OrdinalIgnoreCase.Equals(accountCodeDeliveryProvider, "AzureCommunicationServices"))
{
	builder.Services.AddScoped<IAccountCodeDelivery, AzureAccountCodeDelivery>();
}
else if (builder.Environment.IsDevelopment())
{
	builder.Services.AddScoped<IAccountCodeDelivery, DevelopmentAccountCodeDelivery>();
}
else
{
	builder.Services.AddScoped<IAccountCodeDelivery, DisabledAccountCodeDelivery>();
}

builder.Services.AddScoped<IAccountService, AccountService>();
builder.Services.AddScoped<PluralBridge.Api.Notes.IMemberNotesGateway, PluralBridge.Api.Notes.SqlMemberNotesGateway>();
builder.Services.AddScoped<PluralBridge.Api.Anchors.IAnchorCreationGateway>(services => new PluralBridge.Api.Anchors.SqlAnchorCreationGateway(services.GetRequiredService<IConfiguration>(), services.GetRequiredService<ILogger<PluralBridge.Api.Anchors.SqlAnchorCreationGateway>>()));
builder.Services.AddScoped<PluralBridge.Api.Anchors.IAnchorEditReadGateway>(services => new PluralBridge.Api.Anchors.SqlAnchorEditReadGateway(services.GetRequiredService<IConfiguration>()));

builder.Services.AddScoped<PluralBridge.Api.Anchors.IAnchorEditSaveGateway>(services => new PluralBridge.Api.Anchors.SqlAnchorEditSaveGateway(services.GetRequiredService<IConfiguration>()));
builder.Services.AddScoped<PluralBridge.Api.Relationships.IRelationshipSessionFactory>(services =>
    new PluralBridge.Api.Relationships.SqlRelationshipSessionFactory(services.GetRequiredService<IConfiguration>(),
        services.GetRequiredService<ILogger<PluralBridge.Api.Relationships.SqlRelationshipSessionFactory>>()));
builder.Services.AddScoped<PluralBridge.Api.Relationships.IRelationshipGateway>(services =>
    new PluralBridge.Api.Relationships.RelationshipGateway(services.GetRequiredService<PluralBridge.Api.Relationships.IRelationshipSessionFactory>(),
        services.GetRequiredService<ILogger<PluralBridge.Api.Relationships.RelationshipGateway>>()));
// The workspace tree is a second opening path. The service constructs its SQL session.
// Idle timeout and budget come from WorkspaceContext configuration, not from the browser flag.
builder.Services.AddOptions<WorkspaceContextOptions>()
	.Bind(builder.Configuration.GetSection(WorkspaceContextOptions.SectionName))
	.ValidateOnStart();
builder.Services.AddSingleton<IValidateOptions<WorkspaceContextOptions>, WorkspaceContextOptionsValidator>();
builder.Services.AddSingleton<IWorkspaceClock, SystemWorkspaceClock>();
builder.Services.AddSingleton<IWorkspaceContextSettings, OptionsWorkspaceContextSettings>();
builder.Services.AddSingleton<WorkspaceContextStore>();
builder.Services.AddSingleton<WorkspaceTreeService>();
builder.Services.AddSingleton<PluralBridge.Api.Workspace.IWorkspaceProfileGateway, PluralBridge.Api.Workspace.SqlWorkspaceProfileGateway>();
builder.Services.AddSingleton<PluralBridge.Api.Workspace.WorkspaceMemberDetailService>();
builder.Services.AddSingleton<PluralBridge.Api.Workspace.IWorkspaceAvatarReader, PluralBridge.Api.Workspace.SqlWorkspaceAvatarReader>();
builder.Services.AddSingleton<PluralBridge.Api.Workspace.IAvatarBatchGraphSessions, PluralBridge.Api.Workspace.SqlAvatarBatchGraphSessions>();
builder.Services.AddSingleton<PluralBridge.Api.Workspace.WorkspaceAvatarBatchService>();
builder.Services.AddHostedService<WorkspaceContextCleanupService>();

RequestTraceContext.DetailedRequestTracing =
	builder.Configuration.GetValue("Diagnostics:DetailedRequestTracing", false);

var app = builder.Build();
HostProcessDiagnostics.Register(app.Lifetime);
app.UseMiddleware<PluralBridge.Api.Logging.ApiRequestCompletionMiddleware>();

// Configure the HTTP request pipeline.
if (app.Environment.IsDevelopment())
{
    app.UseSwagger();
    app.UseSwaggerUI();
}

// adds middleware for HTTP -> HTTPS
app.UseHttpsRedirection();

if (app.Environment.IsDevelopment())
{
	// allow cross domain requests
	app.UseCors("Phase2BLocalBrowserProof");
}

// enable authentication
app.UseAuthentication();

// enable authorization middleware
app.UseAuthorization();

// add static app redirects
app.MapGet("/", () => Results.Redirect(Globals.browserAppRoute));

var allowedBrowserCssFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
	"base.css",
	"layout.css",
	"members.css",
	"member-notes.css",
	"add-member-view.css",
	"avatars.css",
	"navigator.css",
	"navigator-demo.css",
	"settings-demo-dialog.css",
	"user-settings-demo.css",
	"account-settings-demo.css",
	"fronting-demo.css",
	"developer-tools.css",
	"legacy-app.css",
	"session-screen.css",
	"account-screens.css",
	"account-profile.css",
	"account-authentication.css",
	"account-security.css",
	"account-settings.css",
	"members-mobile.css",
	"shell.css"
};

var allowedBrowserJsFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
	"bootstrap.js",
	"api-client.js",
	"avatars.js",
	"add-object-dialog.js",
	"add-member-view.js",
	"add-member-dialog.js",
	"relationship-dialog.js",
	"policy-dropdown.js",
	"dialog-tree.js",
	"member-toolbar.js",
	"members.js",
	"developer-tools.js",
	"navigator.js",
	"demo-member-cards.js",
	"navigator-demo.js",
	"settings-demo-dialog.js",
	"user-settings-demo.js",
	"account-settings-demo.js",
	"fronting-demo.js",
	"member-change-tracking.js",
	"member-notes.js",
	"member-card.js",
	"legacy-app.js",
	"session-screen.js",
	"account-screens.js",
	"account-profile.js",
	"account-authentication.js",
	"account-security.js",
	"account-settings.js",
	"account-timezone.js",
	"shell.js"
};

var allowedBrowserImageFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
	"pluralbridge-about-logo-smaller.png",
	"pluralbridge-about-logo-small.png",
	"pluralbridge-nameplate.png",
	"members-workspace-background.jpg",
	"mono-bridge.png",
	"account-bridge.svg",
	"navigator-demo-elizabeth.png",
	"navigator-demo-carrie-ann.png",
	"navigator-demo-heather.png",
	"navigator-demo-margaret.jpg"
};

// require login for the browser button app files
app.MapGet(Globals.browserAppRoute, () =>
{
	var path = Path.Combine(app.Environment.WebRootPath!, "app", "index.html");

	return Results.File(path, "text/html");
}).RequireAuthorization();

app.MapGet("/app/index.html", () =>
{
	var path = Path.Combine(app.Environment.WebRootPath!, "app", "index.html");

	return Results.File(path, "text/html");
}).RequireAuthorization();

app.MapGet("/app/app.css", () =>
{
	var path = Path.Combine(app.Environment.WebRootPath!, "app", "app.css");

	return Results.File(path, "text/css");
}).RequireAuthorization();

app.MapGet("/app/app.js", () =>
{
	var path = Path.Combine(app.Environment.WebRootPath!, "app", "app.js");

	return Results.File(path, "text/javascript");
}).RequireAuthorization();

app.MapGet("/app/css/{fileName}", (string fileName) =>
{
	if (!allowedBrowserCssFiles.Contains(fileName))
	{
		return Results.NotFound();
	}

	var path = Path.Combine(app.Environment.WebRootPath!, "app", "css", fileName);

	return Results.File(path, "text/css");
}).RequireAuthorization();

app.MapGet("/app/js/{fileName}", (string fileName) =>
{
	if (!allowedBrowserJsFiles.Contains(fileName))
	{
		return Results.NotFound();
	}

	var path = Path.Combine(app.Environment.WebRootPath!, "app", "js", fileName);

	return Results.File(path, "text/javascript");
}).RequireAuthorization();

app.MapGet("/app/images/{fileName}", (string fileName) =>
{
	if (!allowedBrowserImageFiles.Contains(fileName))
	{
		return Results.NotFound();
	}

	var path = Path.Combine(app.Environment.WebRootPath!, "app", "images", fileName);
	var extension = Path.GetExtension(fileName);
	var contentType = extension.ToLowerInvariant() switch
	{
		".png" => "image/png",
		".jpg" => "image/jpeg",
		".jpeg" => "image/jpeg",
		".gif" => "image/gif",
		".webp" => "image/webp",
		".svg" => "image/svg+xml",
		_ => "application/octet-stream"
	};

	return Results.File(path, contentType);
}).RequireAuthorization();

var authAssetFiles = new HashSet<string>(StringComparer.OrdinalIgnoreCase)
{
	"auth.css",
	"auth-pages.js",
	"auth-branding.css",
	"auth-background.webp",
	"auth-bridge-logo.jpg"
};

app.MapGet("/auth/{fileName}", (string fileName) =>
{
	if (!authAssetFiles.Contains(fileName))
	{
		return Results.NotFound();
	}

	var path = Path.Combine(
		app.Environment.WebRootPath!,
		"auth",
		fileName);

	var contentType = Path.GetExtension(fileName).ToLowerInvariant() switch
	{
		".css" => "text/css",
		".js" => "text/javascript",
		".webp" => "image/webp",
		".jpg" => "image/jpeg",
		_ => "application/octet-stream"
	};

	return Results.File(path, contentType);
});

// add login/recovery pages
app.MapGet(Globals.browserLoginRoute, () =>
{
	var path = Path.Combine(
		app.Environment.WebRootPath!,
		"auth",
		"login.html");

	return Results.File(path, "text/html");
});

// Registration is an auth page, not an app/src asset. The API register route stays under /api/account/register.
app.MapGet(Globals.browserRegisterRoute, () =>
{
	var path = Path.Combine(
		app.Environment.WebRootPath!,
		"auth",
		"register.html");

	return Results.File(path, "text/html");
});

app.MapGet($"/{Globals.forgotUsernameEndpointSegment}", () =>
{
	var path = Path.Combine(
		app.Environment.WebRootPath!,
		"auth",
		"forgot-username.html");

	return Results.File(path, "text/html");
});

app.MapGet($"/{Globals.forgotPasswordEndpointSegment}", () =>
{
	var path = Path.Combine(
		app.Environment.WebRootPath!,
		"auth",
		"forgot-password.html");

	return Results.File(path, "text/html");
});

app.MapPost($"/{Globals.forgotUsernameEndpointSegment}", async (
	HttpContext context,
	IAccountService accountService,
	CancellationToken cancellationToken) =>
{
	var form = await context.Request.ReadFormAsync(cancellationToken);
	var email = form["email"].FirstOrDefault() ?? string.Empty;

	var result = await accountService.ForgotUsernameAsync(
		new ForgotUsernameRequest(email),
		cancellationToken);

	var encodedMessage = Uri.EscapeDataString(result.Message ?? string.Empty);
	var status = result.Succeeded ? "success" : "error";

	return Results.Redirect(
		$"/{Globals.forgotUsernameEndpointSegment}?status={status}&message={encodedMessage}");
});

app.MapPost($"/{Globals.forgotPasswordEndpointSegment}", async (
	HttpContext context,
	IAccountService accountService,
	CancellationToken cancellationToken) =>
{
	var form = await context.Request.ReadFormAsync(cancellationToken);
	var usernameOrEmail = form["usernameOrEmail"].FirstOrDefault() ?? string.Empty;

	var result = await accountService.ForgotPasswordAsync(
		new ForgotPasswordRequest(usernameOrEmail),
		cancellationToken);

	var encodedMessage = Uri.EscapeDataString(result.Message ?? string.Empty);
	var status = result.Succeeded ? "success" : "error";

	return Results.Redirect(
		$"/{Globals.forgotPasswordEndpointSegment}?status={status}&message={encodedMessage}");
});

// add login form post endpoint
app.MapPost(Globals.browserLoginRoute, async (
	HttpContext context,
	IAccountService accountService,
	CancellationToken cancellationToken) =>
{
	var form = await context.Request.ReadFormAsync(cancellationToken);

	var usernameOrEmail = form[Globals.browserLoginUserNameField].FirstOrDefault() ?? string.Empty;
	var password = form[Globals.browserLoginPasswordField].FirstOrDefault() ?? string.Empty;
	var requestedReturn = form[Globals.browserLoginReturnField].FirstOrDefault();

	var result = await accountService.LoginAsync(
		new LoginRequest(
			usernameOrEmail,
			password),
		cancellationToken);

	if (result is not
		{
			Succeeded: true,
			Value: { Account: not null } loginResponse
		})
	{
		// A failed password returns to identity entry. A local return path is kept; an external one is dropped.
		var failureLocation = $"{Globals.browserLoginRoute}?error=1";
		if (AuthReturnDestination.IsLocal(requestedReturn))
		{
			failureLocation += "&ReturnUrl=" + Uri.EscapeDataString(requestedReturn!.Trim());
		}

		return Results.Redirect(failureLocation);
	}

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

	await context.SignInAsync(
		CookieAuthenticationDefaults.AuthenticationScheme,
		principal);

	return Results.Redirect(AuthReturnDestination.OrApp(requestedReturn));
});

// add logout endpoint
app.MapPost(Globals.browserLogoutRoute, async (
	HttpContext context,
	IAccountAuditWriter auditWriter,
	CancellationToken cancellationToken) =>
{
	Guid? accountId = null;
	var accountValue = context.User.FindFirstValue(ClaimTypes.NameIdentifier);
	if (Guid.TryParse(accountValue, out var parsedAccountId))
	{
		accountId = parsedAccountId;
	}

	Guid? sessionId = Guid.TryParse(context.User.FindFirstValue(AccountSessionClaims.SessionId), out var parsedSessionId)
		&& parsedSessionId != Guid.Empty
		? parsedSessionId
		: null;

	var signOutWatch = Stopwatch.StartNew();
	await context.SignOutAsync(CookieAuthenticationDefaults.AuthenticationScheme);
	signOutWatch.Stop();
	PluralBridge.Api.Account.AccountWorkflowLog.WriteSignOut(context.TraceIdentifier, accountId, signOutWatch.Elapsed);

	await AccountSessionPersistence.EndForLogoutAsync(context, sessionId, app.Logger, cancellationToken);

	// Record the completed sign-out using the identity captured before clearing the cookie.
	// A storage failure must not prevent a user from signing out.
	try
	{
		await auditWriter.WriteAsync(
			new AccountAuditCommand(
				AccountAuditEvents.LogoutSucceeded,
				AccountOutcomes.Succeeded,
				AccountReasonCodes.None,
				accountId,
				accountId,
				null,
				null,
				context.TraceIdentifier,
				"api",
				"logout",
				null) { SessionId = sessionId },
			cancellationToken);
	}
	catch (Exception exception)
	{
		app.Logger.LogError(exception, "Logout audit write failed.");
	}

	return Results.Redirect(Globals.browserLoginRoute);
}).RequireAuthorization();

#if DEBUG_MODE
// temporary auth diagnostic endpoint
app.MapGet("/whoami", (HttpContext context) => Results.Json(new
{
	isAuthenticated = context.User.Identity?.IsAuthenticated ?? false,
	name = context.User.Identity?.Name ?? string.Empty
}));
#endif

#if DEBUG_MODE
app.MapGet("/debug/browser-paths", () =>
{
	return Results.Json(new
	{
		contentRootPath = app.Environment.ContentRootPath,
		webRootPath = app.Environment.WebRootPath,
		appIndexPath = Path.Combine(app.Environment.WebRootPath!, "app", "index.html"),
		appApiClientPath = Path.Combine(app.Environment.WebRootPath!, "app", "js", "api-client.js"),
		appApiClientExists = File.Exists(Path.Combine(app.Environment.WebRootPath!, "app", "js", "api-client.js"))
	});
}).RequireAuthorization();
#endif

// add API controller endpoints
app.MapControllers().RequireAuthorization();

app.Run();
}
catch (Exception exception)
{
	// The host failure is recorded and then rethrown. Stopping handlers do not flush.
	HostProcessDiagnostics.LogHostFailure(Log.Logger, exception);
	throw;
}
finally
{
	Log.CloseAndFlush();
}
