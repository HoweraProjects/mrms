namespace Mrms.Application.Common;

/// <summary>Serial-number normalization (DR-003 / AC-002). Comparison is always on the normalized value.</summary>
public static class SerialNumber
{
    /// <summary>Trim → strip CR/LF/TAB (and other control chars) → uppercase (invariant).</summary>
    public static string Normalize(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var chars = raw.Trim().Where(c => !char.IsControl(c)).ToArray();
        return new string(chars).ToUpperInvariant();
    }

    /// <summary>Display form: trimmed original with control characters stripped (case preserved).</summary>
    public static string Display(string? raw)
    {
        if (string.IsNullOrWhiteSpace(raw)) return string.Empty;
        var chars = raw.Trim().Where(c => !char.IsControl(c)).ToArray();
        return new string(chars);
    }
}
