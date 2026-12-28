using System.Text;
using System.Text.Json;
using Microsoft.AspNetCore.Mvc;
using System.Threading.RateLimiting;

namespace StarKeepsake.Api;

// Owner evaluation only. No public generation endpoint, no client-supplied
// payment proof, no changes to the Etsy seller-of-record checkout.
public sealed class RelightClient(HttpClient http, IConfiguration config)
{
    public bool IsConfigured => config.GetValue<bool>("Relighting:OwnerTestEnabled") &&
        !string.IsNullOrWhiteSpace(config["Fal:ApiKey"]);
    public const int ProposedPriceCents = 299;
    public static string? PromptFor(string style) => style switch {
        "blue_hour" => "blue hour, soft blue twilight, natural remaining foreground detail",
        "moonlight" => "nighttime with gentle natural moonlight and believable dark water reflections",
        "midnight" => "midnight, natural low light, dark reflections and subtle visible foreground",
        _ => null
    };
    public static bool Authorized(HttpContext context, EtsyConnectionOptions admin)
    {
        var provided = context.Request.Headers["X-Starkeepsake-Admin-Key"].ToString();
        return admin.AdminSetupKey.Length >= 32 && !string.IsNullOrWhiteSpace(provided) &&
            EtsyOAuthProtocol.SecureEquals(provided, admin.AdminSetupKey);
    }

    public static byte[] DecodeResult(JsonElement root)
    {
        if (!root.TryGetProperty("images", out var images) ||
            images.ValueKind != JsonValueKind.Array || images.GetArrayLength() != 1 ||
            !images[0].TryGetProperty("url", out var url) || url.ValueKind != JsonValueKind.String)
            throw new InvalidDataException("No valid inline image.");
        const string prefix = "data:image/png;base64,";
        var data = url.GetString() ?? "";
        // Never follow model-provided URLs or redirects to arbitrary hosts.
        if (!data.StartsWith(prefix, StringComparison.OrdinalIgnoreCase) || data.Length > 28_000_000)
            throw new InvalidDataException("No valid inline PNG.");
        try {
            var png = Convert.FromBase64String(data[prefix.Length..]);
            if (png.Length > 20*1024*1024 || !DesignSecurity.IsImage(png,"image/png"))
                throw new InvalidDataException("Invalid PNG.");
            return png;
        } catch (FormatException) { throw new InvalidDataException("Invalid inline image."); }
    }

    public async Task<byte[]> GenerateAsync(byte[] image, string mime, string style, CancellationToken ct)
    {
        if (!IsConfigured) throw new InvalidOperationException("Owner test disabled.");
        var prompt = PromptFor(style) ?? throw new ArgumentException("Unsupported style.");
        // Documented Time of Day schema: prompt, output_format, sync_mode.
        // Omit aspect_ratio to avoid requesting an arbitrary crop. Output geometry
        // still must be inspected; it is never applied to a live customer design here.
        using var request = new HttpRequestMessage(HttpMethod.Post,"https://fal.run/fal-ai/image-editing/time-of-day");
        request.Headers.TryAddWithoutValidation("Authorization","Key "+config["Fal:ApiKey"]);
        request.Headers.TryAddWithoutValidation("X-Fal-Store-IO","0");
        // Inline result requested; bound any provider-generated CDN media as well.
        request.Headers.TryAddWithoutValidation("X-Fal-Object-Lifecycle-Preference", "{\"expiration_duration_seconds\":3600}");
        request.Content = new StringContent(JsonSerializer.Serialize(new {
            image_url = $"data:{mime};base64,{Convert.ToBase64String(image)}",
            prompt = prompt + ". Preserve composition, people, faces, clothing and objects; change only lighting and atmosphere.",
            output_format = "png", sync_mode = true
        }), Encoding.UTF8, "application/json");
        using var response=await http.SendAsync(request,HttpCompletionOption.ResponseHeadersRead,ct);
        response.EnsureSuccessStatusCode();
        // Limit response before allocating/parsing inline image bytes.
        const int maxResponse = 28_100_000;
        if(response.Content.Headers.ContentLength > maxResponse)
            throw new InvalidDataException("Provider result too large.");
        await using var source=await response.Content.ReadAsStreamAsync(ct);
        using var buffer=new MemoryStream();
        var chunk=new byte[64*1024];
        int n;
        while((n=await source.ReadAsync(chunk.AsMemory(),ct))>0){
            if(buffer.Length+n>maxResponse)throw new InvalidDataException("Provider result too large.");
            buffer.Write(chunk,0,n);
        }
        buffer.Position=0;
        using var json=await JsonDocument.ParseAsync(buffer,new JsonDocumentOptions{MaxDepth=12},ct);
        return DecodeResult(json.RootElement);
    }
}

public static class RelightEndpoints
{
    private static void Private(HttpContext context){
        context.Response.Headers.CacheControl="private, no-store";
        context.Response.Headers["X-Content-Type-Options"]="nosniff";
        context.Response.Headers["Referrer-Policy"]="no-referrer";
    }
    // Shared cap per API instance, independent of source IP, checked AFTER
    // authentication and validation. A production paid quota must be durable.
    private static readonly FixedWindowRateLimiter TestBudget = new(new FixedWindowRateLimiterOptions {
        PermitLimit=3, Window=TimeSpan.FromHours(1), QueueLimit=0, AutoReplenishment=true
    });
    public static void MapRelightEndpoints(this IEndpointRouteBuilder app)
    {
        app.MapGet("/api/admin/relight/status",(HttpContext ctx,EtsyConnectionOptions admin,RelightClient client)=>{
            Private(ctx);
            if(!RelightClient.Authorized(ctx,admin))return Results.Unauthorized();
            return Results.Ok(new {available=client.IsConfigured, customerAvailable=false, proposedPriceCents=RelightClient.ProposedPriceCents});
        }).RequireRateLimiting("production-admin");
        app.MapPost("/api/admin/relight/test",async (HttpContext ctx,EtsyConnectionOptions admin,RelightClient client)=>{
            Private(ctx);
            if(!RelightClient.Authorized(ctx,admin))return Results.Unauthorized();
            if(!client.IsConfigured)return Results.StatusCode(503);
            if(!ctx.Request.HasFormContentType)return Results.BadRequest();
            try{
                var form=await ctx.Request.ReadFormAsync(ctx.RequestAborted);
                var style=form["style"].ToString();
                var file=form.Files.GetFile("image");
                if(form["consent"].ToString()!="true"||RelightClient.PromptFor(style) is null||
                    file is null||file.Length<12||file.Length>8L*1024*1024||
                    file.ContentType is not ("image/jpeg" or "image/png" or "image/webp"))
                    return Results.BadRequest(new {message="Valid photo, lighting style and explicit consent required."});
                await using var input=file.OpenReadStream();
                using var memory=new MemoryStream();
                await input.CopyToAsync(memory,ctx.RequestAborted);
                var image=memory.ToArray();
                if(!DesignSecurity.IsImage(image,file.ContentType))return Results.BadRequest();
                using var lease=TestBudget.AttemptAcquire(1);
                if(!lease.IsAcquired)return Results.StatusCode(429);
                using var timeout=CancellationTokenSource.CreateLinkedTokenSource(ctx.RequestAborted);
                timeout.CancelAfter(TimeSpan.FromSeconds(120));
                var png=await client.GenerateAsync(image,file.ContentType,style,timeout.Token);
                return Results.Bytes(png,"image/png");
            }catch(OperationCanceledException) when(!ctx.RequestAborted.IsCancellationRequested){
                return Results.Problem("Provider timed out. Do not automatically retry.",statusCode:504);
            }catch(Exception ex) when(ex is HttpRequestException or JsonException or InvalidDataException or InvalidOperationException or ArgumentException){
                // Never log or return provider response content or the photo/key.
                return Results.Problem("Owner relighting test failed or is unavailable.",statusCode:503);
            }
        }).WithMetadata(new RequestSizeLimitAttribute(9L*1024*1024)).RequireRateLimiting("production-admin");
    }
}
