// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Text.RegularExpressions;

namespace PluralBridge.Api.Tests;

/// <summary>
/// Checks the loader, authenticated asset allowlists, and served copies used
/// by Add Member. Browser behavior is exercised through the integration fixture.
/// </summary>
public sealed class AddMemberAssetsTests
{
    [Fact]
    public void Loader_LoadsTheMemberViewAndAdapterBeforeMembers()
    {
        var loader = File.ReadAllText(RepoPath("app", "src", "js", "app.js"));
        var files = Regex.Matches(loader, "\"(js/[^\"]+\\.js)\"")
            .Select(match => match.Groups[1].Value)
            .ToList();

        Assert.Equal(1, files.Count(file => file == "js/add-member-view.js"));
        Assert.Equal(1, files.Count(file => file == "js/add-member-dialog.js"));
        Assert.True(files.IndexOf("js/add-member-view.js") < files.IndexOf("js/add-member-dialog.js"));
        Assert.True(files.IndexOf("js/add-member-dialog.js") < files.IndexOf("js/members.js"));
        Assert.Contains("js/add-object-dialog.js", files);
        Assert.Contains("js/relationship-dialog.js", files);
    }

    [Theory]
    [InlineData("js", "add-member-view.js", "allowedBrowserJsFiles")]
    [InlineData("js", "add-member-dialog.js", "allowedBrowserJsFiles")]
    [InlineData("css", "add-member-view.css", "allowedBrowserCssFiles")]
    public void NewAsset_IsAllowlistedAndItsServedCopyMatches(string folder, string file, string allowlist)
    {
        var program = File.ReadAllText(RepoPath("api", "PluralBridge.Api", "PluralBridge.Api", "Program.cs"));
        var block = Regex.Match(program, @"var\s+" + allowlist + @"\s*=.*?\{(?<items>.*?)\};", RegexOptions.Singleline);
        Assert.True(block.Success, $"Missing allowlist: {allowlist}");
        var entries = Regex.Matches(block.Groups["items"].Value, "\"([^\"]+)\"")
            .Select(match => match.Groups[1].Value)
            .ToList();
        Assert.Contains(file, entries);

        var source = RepoPath("app", "src", folder, file);
        var served = RepoPath("api", "PluralBridge.Api", "PluralBridge.Api", "wwwroot", "app", folder, file);
        Assert.True(File.Exists(source), $"Missing source asset: {source}");
        Assert.True(File.Exists(served), $"Missing served asset: {served}");
        Assert.Equal(File.ReadAllBytes(source), File.ReadAllBytes(served));
    }

    private static string RepoPath(params string[] parts)
    {
        var sourceDirectory = Path.GetDirectoryName(TestSourcePath())!;
        var root = Path.GetFullPath(Path.Combine(sourceDirectory, "..", ".."));
        return Path.Combine(new[] { root }.Concat(parts).ToArray());
    }

    private static string TestSourcePath([System.Runtime.CompilerServices.CallerFilePath] string sourceFile = "")
    {
        return sourceFile;
    }
}
