// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using PluralBridge.Api.Anchors;

namespace PluralBridge.Api.Tests;

public sealed class AnchorEditSaveTests
{
    [Theory]
    [InlineData(false, null, true)]
    [InlineData(false, "#123456", false)]
    [InlineData(true, null, true)]
    [InlineData(true, "#123456", true)]
    [InlineData(true, "#12345678", true)]
    [InlineData(true, "#123456789", false)]
    [InlineData(true, "#12GG56", false)]
    [InlineData(true, "", false)]
    public void ColorUpdateRequiresExplicitChangeAndValidHex(bool setColor,string? color,bool valid)
    {
        var account=Guid.NewGuid();
        var anchor=Guid.NewGuid();
        var request=new AnchorEditSaveRequest(account,"group",anchor,"group:"+anchor.ToString("D"),
            "Example",null,"inherit",null,"inherit",null,setColor,color);
        Assert.Equal(valid,AnchorEditSaveValidation.Validate(request) is null);
    }
}
