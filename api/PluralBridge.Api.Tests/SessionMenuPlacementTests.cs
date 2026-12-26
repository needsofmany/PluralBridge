// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text.RegularExpressions;

namespace PluralBridge.Api.Tests;

public sealed class SessionMenuPlacementTests
{
    [Fact]
    public void ProductionSessionAppearsOnlyUnderAccountAndKeepsItsContract()
    {
        DirectoryInfo? directory = new DirectoryInfo(AppContext.BaseDirectory);
        while (directory is not null && !File.Exists(Path.Combine(directory.FullName, "app", "src", "index.html")))
            directory = directory.Parent;
        Assert.NotNull(directory);
        var source = File.ReadAllText(Path.Combine(directory.FullName, "app", "src", "index.html"));
        var hosted = File.ReadAllText(Path.Combine(directory.FullName, "api", "PluralBridge.Api", "PluralBridge.Api", "wwwroot", "app", "index.html"));
        Assert.Equal(source.Replace("\r\n", "\n"), hosted.Replace("\r\n", "\n"));
        var main = Section(source, "nav-main-heading");
        var account = Section(source, "nav-account-heading");
        var demo = Section(source, "nav-demo-heading");
        const string contract = "data-contract=\"me\"";
        Assert.Single(Regex.Matches(source, Regex.Escape(contract)).Cast<Match>());
        Assert.DoesNotContain(contract, main, StringComparison.Ordinal);
        Assert.Matches("data-contract=\"me\"\\s*>\\s*Session\\s*</button>", account);
        Assert.Contains("data-shell-session-demo", demo, StringComparison.Ordinal);
        Assert.Contains("data-shell-main", main, StringComparison.Ordinal);
        Assert.Contains("data-shell-placeholder=\"security\"", account, StringComparison.Ordinal);
        Assert.Contains("data-shell-placeholder=\"settings\"", account, StringComparison.Ordinal);
    }

    private static string Section(string html, string heading)
    {
        var match = Regex.Match(html, "<section\\b[^>]*aria-labelledby=\"" + Regex.Escape(heading) + "\"[^>]*>.*?</section>", RegexOptions.Singleline);
        Assert.True(match.Success, "Missing navigation section: " + heading);
        return match.Value;
    }
}
