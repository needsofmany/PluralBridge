// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System;
using System.IO;
using System.Runtime.CompilerServices;
using System.Text.RegularExpressions;
using Xunit;

namespace PluralBridge.Api.Tests;

public sealed class CurrentCustomFieldSqlSourceTests
{
    private static string ReadModule(string name, [CallerFilePath] string sourceFile = "")
        => File.ReadAllText(Path.GetFullPath(Path.Combine(Path.GetDirectoryName(sourceFile)!,
            "..", "..", "scripts", "sqlserver", name + ".sql")));

    [Theory]
    [InlineData("pb_relationship_definition_map")]
    [InlineData("pb_relationship_ensure_definition")]
    [InlineData("pb_read_relationship_dialog")]
    [InlineData("pb_read_relationship_myself")]
    [InlineData("pb_read_relationship_other")]
    [InlineData("pb_save_relationship_myself")]
    [InlineData("pb_save_relationship_other")]
    [InlineData("pb_relationship_labels_for_account")]
    [InlineData("pb_show_tree_relationship_rows_for_account")]
    [InlineData("pb_show_tree_step5_topology_seed_builder")]
    [InlineData("pb_show_tree_step5_final_graph_walk_and_node_labeler")]
    [InlineData("pb_read_custom_fields")]
    [InlineData("pb_read_member_custom_fields")]
    [InlineData("pb_save_member_custom_field")]
    public void CurrentModuleHasIdempotentDdlAndDoesNotSelectAnOldDatabase(string name)
    {
        var sql = ReadModule(name);
        Assert.True(Regex.IsMatch(sql, @"(?im)^\s*CREATE\s+OR\s+ALTER\s+(?:PROC(?:EDURE)?|VIEW|FUNCTION)\b"), name);
        Assert.False(Regex.IsMatch(sql, @"(?im)^\s*USE\s+\[?PluralBridge"), name);
    }

    [Fact]
    public void MappingUsesCanonicalGlobalFieldsAndPreservesComputedRelationshipCode()
    {
        var sql = ReadModule("pb_relationship_definition_map");
        Assert.Matches(@"(?i)globalField\.AccountId\s+IS\s+NULL", sql);
        Assert.Matches(@"(?i)globalField\.ObjectId\s+IS\s+NULL", sql);
        Assert.Matches(@"(?i)globalField\.ObjectType\s+IS\s+NULL", sql);
        Assert.Matches(@"(?i)globalField\.CustomFieldTypeCode", sql);
        Assert.Matches(@"(?i)canonical\.Code", sql);
        Assert.DoesNotMatch(@"(?i)globalField\.\s*\[?(?:FieldTypeCode|DisplayOrderText|SupportsMarkdown|ImportedAtUtc|RelationshipTypeCode)\]?\b", sql);
    }

    [Fact]
    public void DefinitionHelperCannotCreatePrivateRelationshipFields()
    {
        var sql = ReadModule("pb_relationship_ensure_definition");
        Assert.True(Regex.IsMatch(sql, @"(?i)pb_relationship_definition_map") ||
                    (Regex.IsMatch(sql, @"(?i)pb_custom_fields") && Regex.IsMatch(sql, @"(?i)AccountId\s+IS\s+NULL")));
        Assert.DoesNotMatch(@"(?is)\bINSERT\s+(?:INTO\s+)?(?:\[?dbo\]?\.)?\[?pb_custom_fields\]?", sql);
    }

    [Theory]
    [InlineData("pb_read_member_custom_fields")]
    [InlineData("pb_save_member_custom_field")]
    public void MemberFieldSqlDoesNotUseObsoleteInformationMetadata(string name)
    {
        var sql = ReadModule(name);
        Assert.False(Regex.IsMatch(sql, @"(?i)\b(?:DisplayOrderText|SupportsMarkdown|ImportedAtUtc|RelationshipTypeCode)\b"), name);
        Assert.Matches(@"(?i)\bCustomFieldTypeCode\b", sql);
    }

    [Theory]
    [InlineData("pb_read_relationship_other")]
    [InlineData("pb_read_relationship_dialog")]
    public void RelationshipReadersKeepTheWireCodeButUseTheGlobalMapping(string name)
    {
        var sql = ReadModule(name);
        Assert.Matches(@"(?i)\bRelationshipTypeCode\b", sql);
        Assert.Matches(@"(?i)\bpb_relationship_definition_map\b", sql);
        Assert.False(Regex.IsMatch(sql, @"(?is)\bJOIN\s+(?:\[?dbo\]?\.)?\[?pb_custom_fields\]?"), name);
    }
}
