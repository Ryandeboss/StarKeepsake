using System.Text.Json;
using StarKeepsake.Api;

static void Check(bool okay, string message)
{
    if (!okay) throw new Exception("FAIL: " + message);
    Console.WriteLine("PASS: " + message);
}

var ids = Enumerable.Range(0, 300).Select(_ => DesignSecurity.NewId()).ToArray();
Check(ids.All(DesignSecurity.ValidId), "IDs use public SKU-safe format");
Check(ids.Distinct().Count() == ids.Length, "random IDs have no collisions in test batch");
Check(!DesignSecurity.ValidId("SK-not-safe/../../"), "path traversal rejected");
var accessKey = DesignSecurity.NewAccessKey();
var hash = DesignSecurity.HashKey(accessKey);
Check(accessKey.Length == 43 && hash.Length == 32, "private access key has 256-bit entropy");
Check(DesignSecurity.MatchesKey(accessKey, hash), "private key matches its hash");
Check(!DesignSecurity.MatchesKey(DesignSecurity.NewAccessKey(), hash),
    "wrong access key cannot read customer designs");
Check(!DesignSecurity.MatchesKey("", hash), "missing access key rejected");

Check(DesignSecurity.IsImage(new byte[]{137,80,78,71,13,10,26,10,1}, "image/png"),
    "PNG header accepted");
Check(DesignSecurity.IsImage(new byte[]{0xff,0xd8,0xff,0x00}, "image/jpeg"),
    "JPG header accepted");
Check(DesignSecurity.IsImage(
    System.Text.Encoding.ASCII.GetBytes("RIFF0000WEBPVP8 "), "image/webp"),
    "WebP header accepted");
Check(!DesignSecurity.IsImage(System.Text.Encoding.UTF8.GetBytes("<svg></svg>"),
    "image/png"), "content type spoofing rejected");

var spec = JsonSerializer.Serialize(new {
    schemaVersion="1.5", designId="design-placeholder",
    moment=new {date="2026-11-09",location=new {displayName="Chicago"}},
    astronomy=new {catalog="hipparcos"},
    stars=Array.Empty<object>(),
    photo=new {assetId="local-photo"}
});
var above = JsonSerializer.Serialize(new {layout="above",finish="oak"});
var within = JsonSerializer.Serialize(new {layout="within",finish="walnut"});
Check(DesignSecurity.ValidDesignJson(spec, above, false), "complete sky and above-photo design accepted");
Check(!DesignSecurity.ValidDesignJson(spec, within, false), "within-photo design needs foreground");
Check(DesignSecurity.ValidDesignJson(spec, within, true), "prepared foreground permits within-photo design");
Check(!DesignSecurity.ValidDesignJson(spec.Replace("1.5", "1.2"), above, false),
    "unknown schema version rejected");
Check(!DesignSecurity.ValidDesignJson("{}", above, false),
    "incomplete design rejected");

var options = new DesignPersistenceOptions {
    ProjectUrl = "https://example.supabase.co/",
    SecretKey = "sb_secret_" + new string('S', 48),
    StorageBucketName = "starkeepsake-designs"
};
Check(options.IsConfigured, "configured Supabase Postgres + private Storage");
options.SecretKey = "";
Check(!options.IsConfigured, "missing server-side Supabase secret fails closed");
options.SecretKey = "sb_secret_" + new string('S', 48);
options.ProjectUrl = "http://example.supabase.co/";
Check(!options.IsConfigured, "HTTP project URL fails closed");
options.ProjectUrl = "https://example.supabase.co/";
Check(options.IsConfigured, "HTTPS Supabase project URL accepted");
var summaryJson = JsonSerializer.Serialize(new AdminSavedDesignSummary(
    "SK-0123456789ABCDEF", DateTimeOffset.UtcNow, "SAVED_UNPAID",
    "within", "walnut", true));
Check(summaryJson.Contains("SK-0123456789ABCDEF") &&
    !summaryJson.Contains("AccessKey") && !summaryJson.Contains("KeyHash") &&
    !summaryJson.Contains("location") && !summaryJson.Contains("photo"),
    "owner summary contains only non-sensitive design fields");
Console.WriteLine("All M1 design contract tests passed.");

Check(RelightClient.PromptFor("moonlight") is not null &&
    RelightClient.PromptFor("blue_hour") is not null && RelightClient.PromptFor("midnight") is not null &&
    RelightClient.PromptFor("https://example.com") is null, "relight model styles are allowlisted");
var relightPng = new byte[]{137,80,78,71,13,10,26,10,1};
using (var good = JsonDocument.Parse(JsonSerializer.Serialize(new {images=new[]{new {url="data:image/png;base64,"+Convert.ToBase64String(relightPng)}}})))
    Check(RelightClient.DecodeResult(good.RootElement).SequenceEqual(relightPng), "inline PNG accepted");
foreach (var invalidUrl in new[]{"https://example.com/image.png","data:image/png;base64,invalid!"}){
    using var invalid = JsonDocument.Parse(JsonSerializer.Serialize(new {images=new[]{new {url=invalidUrl}}}));
    var rejected=false;
    try{RelightClient.DecodeResult(invalid.RootElement);}catch(InvalidDataException){rejected=true;}
    Check(rejected,"untrusted URL or invalid inline data rejected");
}

Check(DesignSecurity.ValidRelitSelection("{}",false),"legacy design needs no AI asset");
Check(!DesignSecurity.ValidRelitSelection("{}",true),"unexpected AI asset rejected");
Check(DesignSecurity.ValidRelitSelection("{\"photoSource\":\"relit\",\"relightingStyle\":\"moonlight\"}",true),"accepted AI version metadata and asset match");
Check(!DesignSecurity.ValidRelitSelection("{\"photoSource\":\"relit\",\"relightingStyle\":\"moonlight\"}",false),"missing accepted AI asset rejected");
Check(!DesignSecurity.ValidRelitSelection("{\"photoSource\":\"relit\",\"relightingStyle\":\"arbitrary\"}",true),"invalid AI style rejected");

Check(WebOriginPolicy.IsAllowed("https://starkeepsake.vercel.app",false,Array.Empty<string>()), "production origin allowed");
Check(!WebOriginPolicy.IsAllowed("https://unrelated-site.vercel.app",false,Array.Empty<string>()), "unrelated Vercel tenants denied");
Check(!WebOriginPolicy.IsAllowed("http://starkeepsake.vercel.app",false,Array.Empty<string>()), "HTTP storefront origin denied");
Check(!WebOriginPolicy.IsAllowed("https://starkeepsake.vercel.app.evil.invalid",false,Array.Empty<string>()), "lookalike origin denied");
Check(!WebOriginPolicy.IsAllowed("http://localhost:5173",false,Array.Empty<string>()), "loopback excluded in production");
Check(WebOriginPolicy.IsAllowed("http://localhost:5173",true,Array.Empty<string>()), "local development allowed");
Check(WebOriginPolicy.IsAllowed("https://preview.example.invalid",false,new[]{"https://preview.example.invalid"}), "explicit preview allowed");
Check(!WebOriginPolicy.IsAllowed("https://user@starkeepsake.vercel.app",false,Array.Empty<string>()), "embedded credentials denied");
options.ProjectUrl = "https://user@example.supabase.co/";
Check(!options.IsConfigured, "Supabase URL cannot include embedded credentials");

// Retention report uses synthetic metadata only, and never performs a delete.
options.ProjectUrl = "https://example.supabase.co/";
using(var handler=new RetentionFixtureHandler())
using(var client=new HttpClient(handler))
{
    var repo=new DesignRepository(client,options);
    using var report=JsonDocument.Parse(JsonSerializer.Serialize(await repo.RetentionReviewAsync(CancellationToken.None)));
    var root=report.RootElement;
    Check(root.GetProperty("mode").GetString()=="DRY_RUN_ONLY" && !root.GetProperty("deletionEnabled").GetBoolean(),"retention is read-only");
    Check(root.GetProperty("scanned").GetInt32()==2 && root.GetProperty("linked").GetInt32()==1,"aged designs and linked order counted");
    var candidates=root.GetProperty("candidates").EnumerateArray().ToArray();
    Check(candidates.Single(row=>row.GetProperty("designId").GetString()=="SK-0000000000000001").GetProperty("status").GetString()=="HOLD_ORDER_REFERENCE","order-linked design is held");
    Check(candidates.Single(row=>row.GetProperty("designId").GetString()=="SK-0000000000000002").GetProperty("status").GetString()=="REVIEW_UNPAID_CANDIDATE","unlinked design requires review");
    Check(handler.Requests==4,"retention scans only required metadata tables");
    Check(!root.GetRawText().Contains("access_key_hash")&&!root.GetRawText().Contains("design_json"),"no private content in retention report");
}
await PrivateEndpointSecurity.RunAsync(Check);
sealed class RetentionFixtureHandler : HttpMessageHandler
{
    public int Requests {get;private set;}
    protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct)
    {
        Requests++;
        if(request.Method!=HttpMethod.Get)throw new InvalidOperationException("Unexpected write");
        var path=request.RequestUri!.AbsolutePath;
        object rows=path.EndsWith("/customer_designs")
            ? new[]{new{design_id="SK-0000000000000001",created_at=DateTimeOffset.UtcNow.AddDays(-100)},new{design_id="SK-0000000000000002",created_at=DateTimeOffset.UtcNow.AddDays(-101)}}
            : path.EndsWith("/etsy_order_items") ? new[]{new{design_id="SK-0000000000000001"}} : Array.Empty<object>();
        return Task.FromResult(new HttpResponseMessage(System.Net.HttpStatusCode.OK){
            Content=new StringContent(JsonSerializer.Serialize(rows),System.Text.Encoding.UTF8,"application/json")
        });
    }
}
