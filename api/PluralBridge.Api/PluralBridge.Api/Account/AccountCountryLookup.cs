// Copyright (c) 2026 Needs of the Many
// SPDX-License-Identifier: GPL-3.0-or-later
// Country data: DB-IP Lite (https://db-ip.com), CC BY 4.0.
using System.Collections.Concurrent;
using System.IO.Compression;
using System.Net;
using System.Net.Sockets;

namespace PluralBridge.Api.Account;

internal sealed class AccountCountryLookup
{
    private readonly Range[] ipv4;
    private readonly Range[] ipv6;
    private readonly record struct Range(UInt128 Start, UInt128 End, string Country);
    private static readonly ConcurrentDictionary<string, Lazy<AccountCountryLookup?>> cache = new(StringComparer.Ordinal);

    internal static string DefaultPath => Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData),
        "PluralBridge", "GeoIP", "dbip-country-lite.csv.gz");

    private AccountCountryLookup(Range[] ipv4, Range[] ipv6) => (this.ipv4, this.ipv6) = (ipv4, ipv6);

    internal static string? Resolve(IPAddress? address, string? configuredPath, ILogger logger)
    {
        if (!TryPublicAddress(address, out var normalized)) return null;
        var path = string.IsNullOrWhiteSpace(configuredPath) ? DefaultPath : configuredPath;
        var database = cache.GetOrAdd(path, p => new Lazy<AccountCountryLookup?>(() =>
        {
            try { return Load(p); }
            catch (Exception ex) when (ex is IOException || ex is UnauthorizedAccessException || ex is InvalidDataException || ex is ArgumentException || ex is NotSupportedException)
            {
                logger.LogWarning(ex, "IP country database unavailable; country will be unknown until the API restarts.");
                return null;
            }
        })).Value;
        return database?.Find(normalized);
    }

    internal static AccountCountryLookup Load(string path)
    {
        using var file = File.OpenRead(path);
        using var gzip = new GZipStream(file, CompressionMode.Decompress);
        using var reader = new StreamReader(gzip);
        return Read(reader);
    }

    internal static AccountCountryLookup Read(TextReader reader)
    {
        var v4 = new List<Range>();
        var v6 = new List<Range>();
        string? line;
        while ((line = reader.ReadLine()) is not null)
        {
            if (string.IsNullOrWhiteSpace(line)) continue;
            var parts = line.Split(',');
            if (parts.Length != 3
                || !IPAddress.TryParse(parts[0].Trim('"'), out var start)
                || !IPAddress.TryParse(parts[1].Trim('"'), out var end)
                || start.AddressFamily != end.AddressFamily)
                throw new InvalidDataException("Invalid DB-IP country range.");
            var country = parts[2].Trim('"');
            // DB-IP may use a placeholder for ranges without known countries.
            if (country is "" or "-" or "ZZ" or "XX") continue;
            if (country.Length != 2 || country[0] is < 'A' or > 'Z' || country[1] is < 'A' or > 'Z')
                throw new InvalidDataException("Invalid DB-IP country code.");
            var first = ToNumber(start);
            var last = ToNumber(end);
            if (first > last) throw new InvalidDataException("Reversed DB-IP range.");
            (start.AddressFamily == AddressFamily.InterNetwork ? v4 : v6).Add(new Range(first, last, string.Intern(country)));
        }
        if (v4.Count == 0 && v6.Count == 0) throw new InvalidDataException("Empty DB-IP country database.");
        return new AccountCountryLookup(Sort(v4), Sort(v6));
    }

    private static Range[] Sort(List<Range> ranges)
    {
        ranges.Sort((a, b) => a.Start.CompareTo(b.Start));
        for (var i = 1; i < ranges.Count; i++)
            if (ranges[i - 1].End >= ranges[i].Start) throw new InvalidDataException("Overlapping DB-IP ranges.");
        return ranges.ToArray();
    }

    internal string? Find(IPAddress? address)
    {
        if (!TryPublicAddress(address, out var normalized)) return null;
        var number = ToNumber(normalized);
        var ranges = normalized.AddressFamily == AddressFamily.InterNetwork ? ipv4 : ipv6;
        int low = 0, high = ranges.Length - 1;
        while (low <= high)
        {
            var mid = low + (high - low) / 2;
            var range = ranges[mid];
            if (number < range.Start) high = mid - 1;
            else if (number > range.End) low = mid + 1;
            else return range.Country;
        }
        return null;
    }

    private static UInt128 ToNumber(IPAddress address)
    {
        UInt128 result = 0;
        foreach (var b in address.GetAddressBytes()) result = (result << 8) | b;
        return result;
    }

    private static bool TryPublicAddress(IPAddress? address, out IPAddress normalized)
    {
        normalized = address ?? IPAddress.None;
        if (address is null) return false;
        if (address.IsIPv4MappedToIPv6) normalized = address.MapToIPv4();
        if (IPAddress.IsLoopback(normalized)) return false;
        var b = normalized.GetAddressBytes();
        if (normalized.AddressFamily == AddressFamily.InterNetwork)
        {
            return b[0] != 0 && b[0] != 10 && b[0] != 127 && b[0] < 224
                && !(b[0] == 100 && b[1] is >= 64 and <= 127)
                && !(b[0] == 169 && b[1] == 254)
                && !(b[0] == 172 && b[1] is >= 16 and <= 31)
                && !(b[0] == 192 && (b[1] == 168 || (b[1] == 0 && (b[2] == 0 || b[2] == 2))))
                && !(b[0] == 198 && (b[1] is 18 or 19 || (b[1] == 51 && b[2] == 100)))
                && !(b[0] == 203 && b[1] == 0 && b[2] == 113);
        }
        // Global unicast space only; exclude documentation and special ranges.
        return normalized.AddressFamily == AddressFamily.InterNetworkV6 && (b[0] & 0xe0) == 0x20
            && !(b[0] == 0x20 && b[1] == 0x01 && b[2] == 0x0d && b[3] == 0xb8)
            && !(b[0] == 0x3f && b[1] == 0xff && (b[2] & 0xf0) == 0);
    }
}
