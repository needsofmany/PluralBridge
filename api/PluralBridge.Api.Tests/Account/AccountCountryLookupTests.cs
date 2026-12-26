// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
using System.Net;
using Microsoft.Extensions.Logging.Abstractions;
using PluralBridge.Api.Account;

namespace PluralBridge.Api.Tests.Account;

public sealed class AccountCountryLookupTests
{
    private static AccountCountryLookup Fixture() => AccountCountryLookup.Read(new StringReader(
        "9.9.9.0,9.9.9.255,CH\n8.8.8.0,8.8.8.255,US\n2001:4860::,2001:4860:ffff:ffff:ffff:ffff:ffff:ffff,US\n" +
        "127.0.0.0,127.255.255.255,US\n10.0.0.0,10.255.255.255,US\n::1,::1,US\n"));

    [Theory]
    [InlineData("8.8.8.0", "US")]
    [InlineData("8.8.8.255", "US")]
    [InlineData("9.9.9.1", "CH")]
    [InlineData("::ffff:8.8.8.8", "US")]
    [InlineData("2001:4860::8888", "US")]
    [InlineData("8.8.9.0", null)]
    [InlineData("::1", null)]
    [InlineData("127.0.0.1", null)]
    [InlineData("10.0.0.1", null)]
    [InlineData("::ffff:127.0.0.1", null)]
    [InlineData("192.168.1.1", null)]
    [InlineData("2001:db8::1", null)]
    public void Lookup_UsesExactAddressRange(string ip, string? expected) =>
        Assert.Equal(expected, Fixture().Find(IPAddress.Parse(ip)));

    [Fact]
    public void Lookup_MissingDatabaseAndLoopbackReturnUnknown()
    {
        var missing = Path.Combine(Path.GetTempPath(), Guid.NewGuid().ToString("N") + ".gz");
        Assert.Null(AccountCountryLookup.Resolve(IPAddress.Loopback, missing, NullLogger.Instance));
        Assert.Null(AccountCountryLookup.Resolve(IPAddress.Parse("8.8.8.8"), missing, NullLogger.Instance));
        Assert.Null(AccountCountryLookup.Resolve(null, missing, NullLogger.Instance));
    }

    [Fact]
    public void Lookup_InvalidOrOverlappingRangesAreRejected()
    {
        Assert.Throws<InvalidDataException>(() => AccountCountryLookup.Read(new StringReader("incorrect")));
        Assert.Throws<InvalidDataException>(() => AccountCountryLookup.Read(new StringReader(
            "8.8.8.0,8.8.8.255,US\n8.8.8.128,8.8.9.0,US\n")));
    }

    [Fact]
    public void Lookup_InstalledDatasetSupportsIpv4AndIpv6()
    {
        var path = Environment.GetEnvironmentVariable("PB_COUNTRY_TEST_DATABASE");
        // The deployment sets this variable to the checksum-verified download.
        if (string.IsNullOrWhiteSpace(path)) path = AccountCountryLookup.DefaultPath;
        if (!File.Exists(path) && string.IsNullOrWhiteSpace(Environment.GetEnvironmentVariable("PB_COUNTRY_TEST_DATABASE"))) return;
        var data = AccountCountryLookup.Load(path);
        Assert.Equal("US", data.Find(IPAddress.Parse("8.8.8.8")));
        Assert.NotNull(data.Find(IPAddress.Parse("2001:4860:4860::8888")));
        Assert.Null(data.Find(IPAddress.IPv6Loopback));
        Assert.Equal("US", AccountCountryLookup.Resolve(IPAddress.Parse("8.8.8.8"), path, NullLogger.Instance));
        Assert.Null(AccountCountryLookup.Resolve(IPAddress.IPv6Loopback, path, NullLogger.Instance));
    }
}
