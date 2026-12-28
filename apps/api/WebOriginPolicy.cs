namespace StarKeepsake.Api;

// Browser CORS is defense in depth, not a substitute for per-design and owner keys.
// Do not trust every Vercel tenant. Explicit preview/custom origins may be
// configured by the owner; local HTTP is allowed only for development.
public static class WebOriginPolicy
{
    private static readonly string[] ProductionOrigins = [
        "https://starkeepsake.vercel.app",
        "https://starkeepsake-ryans-projects-288f998d.vercel.app",
        "https://starkeepsake-git-main-ryans-projects-288f998d.vercel.app"
    ];
    private static bool TryOrigin(string? value, out Uri? uri)
    {
        if (!Uri.TryCreate(value, UriKind.Absolute, out uri)) return false;
        return uri.UserInfo.Length == 0 && uri.AbsolutePath == "/" &&
            uri.Query.Length == 0 && uri.Fragment.Length == 0 &&
            (uri.Scheme == Uri.UriSchemeHttps || uri.Scheme == Uri.UriSchemeHttp);
    }
    public static bool IsAllowed(string? origin, bool development, IEnumerable<string> configured)
    {
        if (!TryOrigin(origin, out var uri) || uri is null) return false;
        if (development && uri.IsLoopback) return true;
        if (uri.Scheme != Uri.UriSchemeHttps) return false;
        var authority = uri.GetLeftPart(UriPartial.Authority);
        return ProductionOrigins.Concat(configured).Any(candidate =>
            TryOrigin(candidate, out var allowed) && allowed is not null &&
            allowed.Scheme == Uri.UriSchemeHttps &&
            string.Equals(allowed.GetLeftPart(UriPartial.Authority), authority, StringComparison.OrdinalIgnoreCase));
    }
}
