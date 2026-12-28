using System.Net;
using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.RateLimiting;
using Microsoft.Extensions.DependencyInjection;
using StarKeepsake.Api;

internal static class PrivateEndpointSecurity
{
    private const string A = "SK-0000000000000001";
    private const string B = "SK-0000000000000002";
    private static readonly string KeyA = new('a',43), KeyB = new('b',43), Owner = new('o',43);

    public static async Task RunAsync(Action<bool,string> check)
    {
        var options = new DesignPersistenceOptions {
            ProjectUrl="https://synthetic.supabase.co/",
            SecretKey="sb_secret_"+new string('S',48),
            StorageBucketName="starkeepsake-designs"
        };
        using var fixture = new Fixture();
        using var upstream = new HttpClient(fixture);
        var repo = new DesignRepository(upstream,options);
        var builder=WebApplication.CreateBuilder();
        builder.WebHost.ConfigureKestrel(server=>server.Listen(IPAddress.Loopback,0));
        builder.Services.AddSingleton(options);
        builder.Services.AddSingleton(repo);
        builder.Services.AddSingleton(new EtsyConnectionOptions { AdminSetupKey=Owner });
        builder.Services.AddRateLimiter(o=>{
            o.AddFixedWindowLimiter("design-load",v=>{v.PermitLimit=100;v.Window=TimeSpan.FromMinutes(1);});
            o.AddFixedWindowLimiter("design-save",v=>{v.PermitLimit=10;v.Window=TimeSpan.FromMinutes(1);});
            o.AddFixedWindowLimiter("production-admin",v=>{v.PermitLimit=100;v.Window=TimeSpan.FromMinutes(1);});
        });
        await using var app=builder.Build();
        app.UseRateLimiter();
        app.MapDesignPersistenceEndpoints();
        await app.StartAsync();
        try
        {
            using var client=new HttpClient(new HttpClientHandler{AllowAutoRedirect=false}){BaseAddress=new Uri(app.Urls.Single())};
            async Task<HttpResponseMessage> Get(string path,string? key=null,string? owner=null)
            {
                using var request=new HttpRequestMessage(HttpMethod.Get,path);
                if(key!=null)request.Headers.Add("X-Design-Access-Key",key);
                if(owner!=null)request.Headers.Add("X-Starkeepsake-Admin-Key",owner);
                return await client.SendAsync(request);
            }
            foreach(var (id,good,bad) in new[]{(A,KeyA,KeyB),(B,KeyB,KeyA)})
            {
                foreach(var suffix in new[]{"","/assets/original","/assets/foreground","/assets/relit"})
                {
                    var path="/api/designs/"+id+suffix;
                    int before=fixture.AssetReads;
                    foreach(var wrong in new string?[]{null,"",bad,Owner,new string('x',43)})
                    {
                        using var denied=await Get(path,wrong);
                        check(denied.StatusCode==HttpStatusCode.NotFound,"wrong or missing design key denied: "+suffix);
                        check(denied.Headers.CacheControl?.NoStore==true,"denied response no-store");
                        check(!(await denied.Content.ReadAsStringAsync()).Contains("synthetic-private-marker"),"denied response has no private content");
                    }
                    check(fixture.AssetReads==before,"denied asset requests never reach private storage");
                    using var allowed=await Get(path,good);
                    check(allowed.StatusCode==HttpStatusCode.OK,"correct key allowed: "+suffix);
                    check(allowed.Headers.CacheControl?.NoStore==true,"authorized response no-store");
                    if(suffix.Length>0){
                        check(fixture.AssetReads==before+1,"only authorized asset read reaches storage");
                        check((await allowed.Content.ReadAsByteArrayAsync()).SequenceEqual(Fixture.Bytes(id)),"asset is from matching design");
                    }else{
                        using var doc=JsonDocument.Parse(await allowed.Content.ReadAsStringAsync());
                        check(doc.RootElement.GetProperty("designId").GetString()==id,"metadata bound to requested design");
                        check(!doc.RootElement.TryGetProperty("access_key_hash",out _),"metadata never returns key hash");
                    }
                }
            }
            foreach(var owner in new string?[]{null,KeyA,KeyB,new string('x',43)}){
                using var denied=await Get("/api/admin/designs/retention",owner:owner);
                check(denied.StatusCode==HttpStatusCode.Unauthorized,"customer key cannot open owner retention endpoint");
            }
            using(var allowed=await Get("/api/admin/designs/retention",owner:Owner)){
                check(allowed.IsSuccessStatusCode,"owner retention review available");
                using var doc=JsonDocument.Parse(await allowed.Content.ReadAsStringAsync());
                check(doc.RootElement.GetProperty("mode").GetString()=="DRY_RUN_ONLY"&&!doc.RootElement.GetProperty("deletionEnabled").GetBoolean(),"retention endpoint cannot delete");
            }
            check(fixture.Writes==0,"no upstream writes during endpoint rehearsal");
        }
        finally { await app.StopAsync(); }
    }
    private sealed class Fixture : HttpMessageHandler
    {
        public int AssetReads, Writes;
        public static byte[] Bytes(string id)=>Encoding.UTF8.GetBytes("synthetic-private-marker-"+id);
        protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request,CancellationToken ct)
        {
            if(request.Method!=HttpMethod.Get){Writes++;throw new InvalidOperationException("Unexpected fixture write");}
            var uri=request.RequestUri!;
            if(uri.AbsolutePath.Contains("/storage/v1/object/authenticated/")){
                AssetReads++;
                var id=uri.AbsolutePath.Contains(A)?A:B;
                return Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){Content=new ByteArrayContent(Bytes(id))});
            }
            if(uri.AbsolutePath.EndsWith("/customer_designs")&&uri.Query.Contains("design_id=eq.")){
                var id=uri.Query.Contains("design_id=eq."+A)?A:B;
                var row=new {
                    design_id=id,
                    access_key_hash=Convert.ToHexString(DesignSecurity.HashKey(id==A?KeyA:KeyB)),
                    created_at=DateTimeOffset.UtcNow,
                    design_json=new{schemaVersion="1.5",designId=id,marker="synthetic-private-marker"},
                    preferences_json=new{photoSource="relit",relightingStyle="moonlight",layout="within",finish="walnut"},
                    original_mime="image/png",foreground_mime="image/png"
                };
                return Json(new[]{row});
            }
            return Json(Array.Empty<object>());
        }
        private static Task<HttpResponseMessage> Json(object data)=>Task.FromResult(new HttpResponseMessage(HttpStatusCode.OK){
            Content=new StringContent(JsonSerializer.Serialize(data),Encoding.UTF8,"application/json")
        });
    }
}
