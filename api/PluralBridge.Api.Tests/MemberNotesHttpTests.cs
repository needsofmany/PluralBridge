// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.DependencyInjection.Extensions;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;
using PluralBridge.Api.Notes;

namespace PluralBridge.Api.Tests;

/// <summary>Real HTTP routing/authentication/JSON with a fake Notes gateway; no database service is called.</summary>
public sealed class MemberNotesHttpTests
{
    private const string Member = "11111111-1111-4111-8111-111111111111";
    private const string Anchor = "22222222-2222-4222-8222-222222222222";
    private const string Note = "33333333-3333-4333-8333-333333333333";
    private const string Route = "/api/me/members/" + Member + "/notes";
    private sealed class FakeGateway : IMemberNotesGateway
    {
        public int Calls;
        private bool deleted;
        private MemberNote note = new(Guid.Parse(Note), "Imported", "**Body**", true, false, new DateTime(2026, 12, 14), null);
        public Task<IReadOnlyList<MemberNote>> ReadAsync(ClaimsPrincipal user, Guid memberId, MemberNotesAnchor anchor, CancellationToken cancellationToken)
        { Calls++; return Task.FromResult<IReadOnlyList<MemberNote>>(deleted ? [] : [note]); }
        public Task<MemberNote> SaveAsync(ClaimsPrincipal user, Guid memberId, Guid? noteId, MemberNotesAnchor anchor,
            string title, string body, string? revision, CancellationToken cancellationToken)
        {
            Calls++;
            if (noteId.HasValue && revision != note.Revision) throw new MemberNotesException(409, "Note changed.");
            note = note with { Title = title, Body = body, UpdatedAtUtc = DateTime.UtcNow };
            return Task.FromResult(note);
        }
        public Task DeleteAsync(ClaimsPrincipal user, Guid memberId, Guid noteId, MemberNotesAnchor anchor,
            string expectedRevision, CancellationToken cancellationToken)
        {
            Calls++;
            if (deleted || noteId != note.Id) throw new MemberNotesException(404, "Note not found.");
            if (expectedRevision != note.Revision) throw new MemberNotesException(409, "Note changed.");
            deleted = true;
            return Task.CompletedTask;
        }
    }
    public sealed class TestAuthentication(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder)
        : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
            => Task.FromResult(Request.Headers.ContainsKey("X-Notes-Test")
                ? AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.Name, "fake-test")], "NotesTest")), "NotesTest"))
                : AuthenticateResult.NoResult());
    }
    private sealed class Factory(FakeGateway gateway) : WebApplicationFactory<Program>
    {
        protected override void ConfigureWebHost(IWebHostBuilder builder)
        {
            builder.UseEnvironment("Testing");
            builder.ConfigureServices(services =>
            {
                services.RemoveAll<IMemberNotesGateway>();
                services.AddSingleton<IMemberNotesGateway>(gateway);
                services.AddAuthentication(options =>
                {
                    options.DefaultAuthenticateScheme = "NotesTest";
                    options.DefaultChallengeScheme = "NotesTest";
                }).AddScheme<AuthenticationSchemeOptions, TestAuthentication>("NotesTest", _ => { });
            });
        }
    }
    [Fact] public async Task UnauthenticatedRequestNeverReachesNotesGateway()
    {
        var gateway = new FakeGateway(); await using var factory = new Factory(gateway);
        using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        var response = await client.GetAsync(Route);
        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
        Assert.Equal(0, gateway.Calls);
    }
    [Fact] public async Task DeleteRequiresAuthenticationAndCurrentRevision()
    {
        var gateway = new FakeGateway(); await using var factory = new Factory(gateway);
        using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost"), AllowAutoRedirect = false });
        async Task<HttpStatusCode> Delete(string revision)
        {
            using var message = new HttpRequestMessage(HttpMethod.Delete, Route + "/" + Note)
            {
                Content = JsonContent.Create(new { anchorObjectType = "group", anchorObjectId = Anchor, anchorName = "Home",
                    branch = "group:" + Anchor, expectedRevision = revision })
            };
            using var response = await client.SendAsync(message);
            return response.StatusCode;
        }
        Assert.Equal(HttpStatusCode.Unauthorized, await Delete(new string('0', 64)));
        Assert.Equal(0, gateway.Calls);
        client.DefaultRequestHeaders.Add("X-Notes-Test", "1");
        var query = "?anchorObjectType=group&anchorObjectId=" + Anchor + "&anchorName=Home&branch=group:" + Anchor;
        using var initial = JsonDocument.Parse(await client.GetStringAsync(Route + query));
        var revision = initial.RootElement.GetProperty("notes")[0].GetProperty("revision").GetString()!;
        Assert.Equal(HttpStatusCode.Conflict, await Delete(new string('0', 64)));
        Assert.Equal(HttpStatusCode.NoContent, await Delete(revision));
        using var after = JsonDocument.Parse(await client.GetStringAsync(Route + query));
        Assert.Equal(0, after.RootElement.GetProperty("notes").GetArrayLength());
        Assert.Equal(HttpStatusCode.NotFound, await Delete(revision));
    }
    [Fact] public async Task AuthenticatedReadAndWritesUseTheBrowserContract()
    {
        var gateway = new FakeGateway(); await using var factory = new Factory(gateway);
        using var client = factory.CreateClient(new() { BaseAddress = new Uri("https://localhost") });
        client.DefaultRequestHeaders.Add("X-Notes-Test", "1");
        var query = "?anchorObjectType=group&anchorObjectId=" + Anchor + "&anchorName=Home&branch=group:" + Anchor;
        using var result = JsonDocument.Parse(await client.GetStringAsync(Route + query));
        var note = result.RootElement.GetProperty("notes")[0];
        Assert.Equal(Note, note.GetProperty("id").GetString());
        Assert.True(note.GetProperty("supportsMarkdown").GetBoolean());
        var body = new { anchorObjectType = "group", anchorObjectId = Anchor, anchorName = "Home", branch = "group:" + Anchor,
            title = "Changed", body = "### Heading\n\n**Rich body**", expectedRevision = note.GetProperty("revision").GetString() };
        var save = await client.PutAsJsonAsync(Route + "/" + Note, body);
        Assert.Equal(HttpStatusCode.OK, save.StatusCode);
        using var accepted = JsonDocument.Parse(await save.Content.ReadAsStringAsync());
        Assert.Equal(body.body, accepted.RootElement.GetProperty("note").GetProperty("body").GetString());
        Assert.NotEqual(body.expectedRevision, accepted.RootElement.GetProperty("note").GetProperty("revision").GetString());
        var conflict = await client.PutAsJsonAsync(Route + "/" + Note, body);
        Assert.Equal(HttpStatusCode.Conflict, conflict.StatusCode);
        Assert.Contains("Note changed", await conflict.Content.ReadAsStringAsync());
        var created = await client.PostAsJsonAsync(Route, body);
        Assert.Equal(HttpStatusCode.OK, created.StatusCode);
    }
}
