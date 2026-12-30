using System.Globalization;
using System.Security.Cryptography;
using System.Text;
using System.Text.RegularExpressions;

namespace StarKeepsake.Api;

// A short-lived receipt-bound proof of private saved-design access. Not an
// Etsy payment credential and not a private editing link. No proof persisted.
public static class EtsyDesignCorrection
{
    private static string Signature(string key,string value) =>
        Convert.ToHexString(HMACSHA256.HashData(Encoding.UTF8.GetBytes(key),Encoding.UTF8.GetBytes("etsy-correction-v1|"+value)));
    public static string Create(string secret,string designId,long receipt,DateTimeOffset now)
    {
        if(secret.Length<32||!DesignSecurity.ValidId(designId)||receipt<1)throw new ArgumentException("Invalid correction proof");
        var payload=designId+"."+receipt.ToString(CultureInfo.InvariantCulture)+"."+now.AddHours(24).ToUnixTimeSeconds().ToString(CultureInfo.InvariantCulture);
        return payload+"."+Signature(secret,payload);
    }
    public static bool Verify(string secret,string designId,long receipt,string? proof,DateTimeOffset now)
    {
        if(secret.Length<32||!DesignSecurity.ValidId(designId)||receipt<1||proof is null||proof.Length>160)return false;
        var p=proof.Split('.');
        if(p.Length!=4||p[0]!=designId||p[1]!=receipt.ToString(CultureInfo.InvariantCulture)
           ||!long.TryParse(p[2],NumberStyles.None,CultureInfo.InvariantCulture,out var expiry)
           ||expiry<now.ToUnixTimeSeconds()||expiry>now.AddHours(24).ToUnixTimeSeconds()
           ||!Regex.IsMatch(p[3],"^[0-9A-F]{64}$"))return false;
        return EtsyOAuthProtocol.SecureEquals(p[3],Signature(secret,string.Join(".",p.Take(3))));
    }
    public record Request(string DesignId,string Proof,bool BuyerConfirmed);
}
