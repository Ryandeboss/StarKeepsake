using System.Globalization;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.Mvc;
using StarKeepsake.Api;

var builder = WebApplication.CreateBuilder(args);

// Geoapify authenticates via apiKey in the query: never log this HttpClient's URL.
builder.Logging.AddFilter("System.Net.Http.HttpClient.GeoapifyClient", LogLevel.Warning);
builder.Services.AddHttpClient<GeoapifyClient>(client =>
{
    client.BaseAddress = new Uri("https://api.geoapify.com/");
    client.Timeout = TimeSpan.FromSeconds(12);
});

builder.Services.AddHttpClient<AzureMapsClient>(client =>
{
    client.BaseAddress = new Uri("https://atlas.microsoft.com/");
    client.Timeout = TimeSpan.FromSeconds(10);
});

builder.Services.AddHttpClient<DesignEngineClient>(client =>
{
    var baseUrl = builder.Configuration["DesignEngine:BaseUrl"];
    if (Uri.TryCreate(baseUrl, UriKind.Absolute, out var uri))
    {
        client.BaseAddress = uri;
    }

    client.Timeout = TimeSpan.FromSeconds(45);
});

builder.Services.AddHttpClient<SkyMaskClient>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(90);
});

builder.Services.AddHttpClient<RelightClient>(client => client.Timeout = TimeSpan.FromSeconds(125))
    .ConfigurePrimaryHttpMessageHandler(() => new HttpClientHandler { AllowAutoRedirect = false });
// Keep provider headers and payloads out of request logs.
builder.Logging.AddFilter("System.Net.Http.HttpClient.RelightClient", LogLevel.Warning);

builder.Services.AddCors(options =>
{
    options.AddPolicy("web", policy =>
    {
        policy
            .SetIsOriginAllowed(origin =>
            {
                if (!Uri.TryCreate(origin, UriKind.Absolute, out var uri))
                {
                    return false;
                }

                return uri.Host.Equals("starkeepsake.vercel.app", StringComparison.OrdinalIgnoreCase)
                    || uri.Host.EndsWith(".vercel.app", StringComparison.OrdinalIgnoreCase)
                    || uri.Host.Equals("localhost", StringComparison.OrdinalIgnoreCase)
                    || uri.Host.Equals("127.0.0.1", StringComparison.OrdinalIgnoreCase);
            })
            .AllowAnyHeader()
            .AllowAnyMethod();
    });
});

builder.Services.AddRateLimiter(options =>
{
    options.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    options.AddPolicy("production-admin", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 50, Window = TimeSpan.FromMinutes(10),
                QueueLimit = 0, AutoReplenishment = true
            }));
    options.AddPolicy("production-sync", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 5, Window = TimeSpan.FromMinutes(10),
                QueueLimit = 0, AutoReplenishment = true
            }));
    options.AddPolicy("production-webhook", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 120, Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0, AutoReplenishment = true
            }));
    options.AddPolicy("etsy-admin", context =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: context.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 8,
                Window = TimeSpan.FromMinutes(10),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
    options.AddPolicy("design-save", ctx =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 6,
                Window = TimeSpan.FromHours(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
    options.AddPolicy("design-load", ctx =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: ctx.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 80,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
    options.AddPolicy("maps", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 60,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));

    options.AddPolicy("engraving", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 12,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));

    // Sky segmentation invokes a metered third-party model, so throttle by IP.
    options.AddPolicy("sky-mask", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 3,
                Window = TimeSpan.FromMinutes(10),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));

    options.AddPolicy("astronomy", httpContext =>
        RateLimitPartition.GetFixedWindowLimiter(
            partitionKey: httpContext.Connection.RemoteIpAddress?.ToString() ?? "unknown",
            factory: _ => new FixedWindowRateLimiterOptions
            {
                PermitLimit = 20,
                Window = TimeSpan.FromMinutes(1),
                QueueLimit = 0,
                AutoReplenishment = true,
            }));
});

builder.Services.AddSingleton(
    builder.Configuration.GetSection("Etsy").Get<EtsyConnectionOptions>() ?? new EtsyConnectionOptions());
builder.Services.AddHttpClient<EtsyApiClient>(client =>
{
    client.BaseAddress = new Uri("https://api.etsy.com/");
    client.Timeout = TimeSpan.FromSeconds(20);
});
builder.Services.AddTransient<EtsyTokenStore>();
builder.Services.AddTransient<EtsyTokenProvider>();
builder.Services.AddHttpClient<EtsyProductionClient>(client =>
{
    client.BaseAddress = new Uri("https://api.etsy.com/");
    client.Timeout = TimeSpan.FromSeconds(25);
});
builder.Services.AddHttpClient<EtsyProductionRepository>(client =>
    client.Timeout = TimeSpan.FromSeconds(30));
builder.Services.AddTransient<EtsyProductionService>();
builder.Services.AddHttpClient<MaterialPlanningRepository>(client=>client.Timeout=TimeSpan.FromSeconds(30));
builder.Services.AddHttpClient<ProcurementRepository>(client=>client.Timeout=TimeSpan.FromSeconds(20));
// Amazon Business Product Search is strictly read-only; endpoints/hostnames are fixed.
// Azure secrets stay exclusively server-side; no browser tokens or buyer email.
builder.Services.AddSingleton(
    builder.Configuration.GetSection("AmazonBusiness").Get<AmazonBusinessCatalogOptions>()
        ?? new AmazonBusinessCatalogOptions());
builder.Services.AddHttpClient("AmazonBusinessLwa",client=>{
    client.BaseAddress=new Uri("https://api.amazon.com/");
    client.Timeout=TimeSpan.FromSeconds(12);
}).ConfigurePrimaryHttpMessageHandler(()=>new HttpClientHandler{
    AllowAutoRedirect=false,UseCookies=false
});
builder.Services.AddHttpClient("AmazonBusinessProductSearch",client=>{
    client.BaseAddress=new Uri("https://na.business-api.amazon.com/");
    client.Timeout=TimeSpan.FromSeconds(20);
}).ConfigurePrimaryHttpMessageHandler(()=>new HttpClientHandler{
    AllowAutoRedirect=false,UseCookies=false
});
builder.Services.AddSingleton<AmazonBusinessCatalogClient>();
// Do not log LWA form bodies or the authorization/user-email request headers.
builder.Logging.AddFilter("System.Net.Http.HttpClient.AmazonBusiness",LogLevel.Warning);
builder.Services.AddHttpClient<FramePricingService>(client=>client.Timeout=TimeSpan.FromSeconds(12));
builder.Logging.AddFilter("System.Net.Http.HttpClient.EtsyProductionClient", LogLevel.Warning);
builder.Logging.AddFilter("System.Net.Http.HttpClient.EtsyProductionRepository", LogLevel.Warning);

builder.Services.AddSingleton(
    builder.Configuration.GetSection("Designs").Get<DesignPersistenceOptions>() ??
    new DesignPersistenceOptions());
builder.Services.AddHttpClient<DesignRepository>(client =>
{
    client.Timeout = TimeSpan.FromSeconds(60);
});
builder.Logging.AddFilter("System.Net.Http.HttpClient.DesignRepository", LogLevel.Warning);
builder.Services.Configure<Microsoft.AspNetCore.Http.Features.FormOptions>(opts =>
{
    opts.MultipartBodyLengthLimit = DesignSecurity.MaxRequestBytes;
});

var app = builder.Build();
var deploymentCommitSha = builder.Configuration["Deployment:CommitSha"] ?? "unknown";

app.UseCors("web");
app.UseRateLimiter();
app.MapDesignPersistenceEndpoints();
app.MapRelightEndpoints();
app.MapEtsyConnectionEndpoints();
app.MapEtsyProductionEndpoints();
app.MapMaterialPlanningEndpoints();
app.MapProcurementEndpoints();
app.MapGet("/api/storefront/frame-prices",async (HttpContext ctx,FramePricingService service)=>{
    ctx.Response.Headers.CacheControl="no-store";
    return Results.Ok(await service.QuotesAsync(ctx.RequestAborted));
}).RequireRateLimiting("astronomy");

app.MapGet("/health", () => Results.Ok(new
{
    service = "StarKeepsake.Api",
    status = "healthy",
    commitSha = deploymentCommitSha
}));

app.MapGet("/api/locations/search", async (
    string? q,
    GeoapifyClient geoapify,
    AzureMapsClient maps,
    CancellationToken cancellationToken) =>
{
    if (string.IsNullOrWhiteSpace(q) || q.Trim().Length < 2)
    {
        return Results.BadRequest(new
        {
            code = "invalid_location_query",
            message = "Enter at least two characters to search for a location."
        });
    }

    if (q.Trim().Length > 200)
    {
        return Results.BadRequest(new
        {
            code = "location_query_too_long",
            message = "Keep your location search under 200 characters."
        });
    }

    try
    {
        // Prefer Geoapify with a configured server-only key; Azure Maps remains a fallback.
        var results = geoapify.IsConfigured
            ? await geoapify.SearchLocationsAsync(q, cancellationToken)
            : await maps.SearchLocationsAsync(q, cancellationToken);
        return Results.Ok(results);
    }
    catch (GeoapifyException exception)
    {
        return Results.Problem(
            title: "Location service unavailable",
            detail: exception.Message,
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    catch (AzureMapsException exception)
    {
        return Results.Problem(
            title: "Location service unavailable",
            detail: exception.Message,
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}).RequireRateLimiting("maps");

app.MapPost("/api/moments/resolve", async (
    ResolveMomentRequest request,
    GeoapifyClient geoapify,
    AzureMapsClient maps,
    CancellationToken cancellationToken) =>
{
    if (!DateOnly.TryParseExact(
        request.Date,
        "yyyy-MM-dd",
        CultureInfo.InvariantCulture,
        DateTimeStyles.None,
        out var date))
    {
        return Results.BadRequest(new
        {
            code = "invalid_date",
            message = "Choose a valid calendar date."
        });
    }

    if (request.Location.Latitude is < -90 or > 90 ||
        request.Location.Longitude is < -180 or > 180)
    {
        return Results.BadRequest(new
        {
            code = "invalid_coordinates",
            message = "The selected location has invalid coordinates."
        });
    }

    TimeOnly? localTime = null;

    if (!request.ExactTimeUnknown)
    {
        if (string.IsNullOrWhiteSpace(request.Time) ||
            !TimeOnly.TryParseExact(
                request.Time,
                "HH:mm",
                CultureInfo.InvariantCulture,
                DateTimeStyles.None,
                out var parsedTime))
        {
            return Results.BadRequest(new
            {
                code = "invalid_time",
                message = "Choose a valid local time or mark the exact time as unknown."
            });
        }

        localTime = parsedTime;
    }

    try
    {
        // Geoapify normally returns an IANA zone alongside the geocode.
        // Only missing zones require a second reverse-geocoding request.
        var timeZoneId = geoapify.IsConfigured
            ? request.Location.Source == "geoapify" &&
              !string.IsNullOrWhiteSpace(request.Location.TimeZoneId)
                ? request.Location.TimeZoneId
                : await geoapify.GetTimeZoneIdAsync(
                    request.Location.Latitude, request.Location.Longitude, cancellationToken)
            : await maps.GetTimeZoneIdAsync(
                request.Location.Latitude, request.Location.Longitude, cancellationToken);

        string? localDateTime = null;
        string? utcDateTime = null;

        if (localTime is not null)
        {
            var zone = TimeZoneInfo.FindSystemTimeZoneById(timeZoneId);
            var local = date.ToDateTime(localTime.Value, DateTimeKind.Unspecified);

            if (zone.IsInvalidTime(local))
            {
                return Results.BadRequest(new
                {
                    code = "invalid_dst_time",
                    message = "That local time does not exist because the clocks move forward. Choose another time."
                });
            }

            if (zone.IsAmbiguousTime(local))
            {
                return Results.Conflict(new
                {
                    code = "ambiguous_dst_time",
                    message = "That local time occurs twice because the clocks move back. Choose a nearby time for now."
                });
            }

            var utc = TimeZoneInfo.ConvertTimeToUtc(local, zone);
            localDateTime = local.ToString("yyyy-MM-dd'T'HH:mm:ss", CultureInfo.InvariantCulture);
            utcDateTime = utc.ToString("O", CultureInfo.InvariantCulture);
        }

        var resolvedLocation = new ResolvedLocation(
            request.LocationQuery.Trim(),
            request.Location.DisplayName,
            request.Location.FormattedAddress,
            request.Location.Latitude,
            request.Location.Longitude,
            timeZoneId,
            NormalizeConfidence(request.Location.Confidence));

        return Results.Ok(new ResolvedMomentResponse(
            request.Date,
            request.ExactTimeUnknown ? null : request.Time,
            request.ExactTimeUnknown,
            resolvedLocation,
            localDateTime,
            utcDateTime));
    }
    catch (TimeZoneNotFoundException)
    {
        return Results.Problem(
            title: "Time zone unavailable",
            detail: "The selected location returned a time zone this server could not resolve.",
            statusCode: StatusCodes.Status502BadGateway);
    }
    catch (GeoapifyException exception)
    {
        return Results.Problem(
            title: "Location service unavailable",
            detail: exception.Message,
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    catch (AzureMapsException exception)
    {
        return Results.Problem(
            title: "Location service unavailable",
            detail: exception.Message,
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}).RequireRateLimiting("maps");


app.MapPost("/api/astronomy/stars", async (
    GenerateAstronomyRequest request,
    DesignEngineClient designEngine,
    CancellationToken cancellationToken) =>
{
    if (request.Moment.Location is null)
    {
        return Results.BadRequest(new
        {
            code = "location_not_resolved",
            message = "Resolve a location before generating the star field."
        });
    }

    try
    {
        var response = await designEngine.GenerateStarsAsync(
            new AstronomyEngineRequest(
                request.Moment.Date,
                request.Moment.UtcDateTime,
                request.Moment.ExactTimeUnknown,
                request.Moment.Location.TimeZoneId,
                request.Moment.Location.Latitude,
                request.Moment.Location.Longitude,
                request.SkySettings.MagnitudeLimit,
                request.SkySettings.MaxStars,
                request.SkySettings.MinSeparationMm,
                request.FramePresetId ?? "11x14",
                request.PhotoAspectRatio),
            cancellationToken);

        return Results.Ok(response);
    }
    catch (DesignEngineException exception)
    {
        return Results.Problem(
            title: "Astronomy service unavailable",
            detail: exception.Message,
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
}).RequireRateLimiting("astronomy");

app.MapPost("/api/engraving/preview", async (
    HttpRequest request,
    DesignEngineClient designEngine,
    CancellationToken cancellationToken) =>
{
    const long maxPhotoBytes = 10L * 1024 * 1024;

    if (!request.HasFormContentType)
    {
        return Results.BadRequest(new { message = "Choose a JPG, PNG, or WebP photo." });
    }

    try
    {
        var form = await request.ReadFormAsync(cancellationToken);
        var photo = form.Files.GetFile("image");

        if (photo is null || photo.Length == 0)
        {
            return Results.BadRequest(new { message = "Choose a photo to process." });
        }

        if (photo.Length > maxPhotoBytes)
        {
            return Results.Problem(
                title: "Photo too large",
                detail: "Choose a photo no larger than 10 MB.",
                statusCode: StatusCodes.Status413PayloadTooLarge);
        }

        if (photo.ContentType is not ("image/jpeg" or "image/png" or "image/webp"))
        {
            return Results.BadRequest(new { message = "Use a JPG, PNG, or WebP photo." });
        }

        var framePresetId = form["framePresetId"].ToString();
        var aspectString = form["photoAspectRatio"].ToString();
        double? photoAspectRatio = null;
        if (aspectString.Length > 0)
        {
            if (!double.TryParse(aspectString,
                System.Globalization.NumberStyles.Float,
                System.Globalization.CultureInfo.InvariantCulture,
                out var parsedAspect) ||
                !double.IsFinite(parsedAspect) || parsedAspect < 0.35 || parsedAspect > 3.0)
                return Results.BadRequest(new { message = "Choose a valid source photo aspect ratio." });
            photoAspectRatio = parsedAspect;
        }
        var fitMode = form["fitMode"].ToString();
        var cropJson = form["crop"].ToString();
        if (framePresetId is not ("auto" or "8x10" or "11x14" or "16x20") ||
            (framePresetId == "auto" && photoAspectRatio is null) ||
            fitMode is not ("contain" or "cover") ||
            cropJson.Length is < 2 or > 512)
        {
            return Results.BadRequest(new { message = "Choose valid frame and crop settings." });
        }

        using var stream = photo.OpenReadStream();
        var engravingPng = await designEngine.GenerateEngravingPreviewAsync(
            stream, photo.ContentType, framePresetId, photoAspectRatio, fitMode, cropJson, cancellationToken);

        request.HttpContext.Response.Headers.CacheControl = "no-store";
        return Results.Bytes(engravingPng, contentType: "image/png");
    }
    catch (InvalidDataException)
    {
        return Results.BadRequest(new { message = "The photo upload is invalid." });
    }
    catch (DesignEngineInputException exception)
    {
        return Results.BadRequest(new { message = exception.Message });
    }
    catch (DesignEngineException)
    {
        return Results.Problem(
            title: "Engraving preview unavailable",
            detail: "We could not generate the engraving preview right now.",
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    catch (HttpRequestException)
    {
        return Results.Problem(
            title: "Engraving preview unavailable",
            detail: "We could not contact the engraving service right now.",
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
    {
        return Results.Problem(
            title: "Engraving preview timeout",
            detail: "The engraving preview took too long. Please try again.",
            statusCode: StatusCodes.Status504GatewayTimeout);
    }
})
.WithMetadata(new RequestSizeLimitAttribute(11L * 1024 * 1024))
.RequireRateLimiting("engraving");

// This endpoint is disabled unless Fal:ApiKey is set in Azure's server-side
// configuration. Never expose that credential through a VITE_ setting.
app.MapGet("/api/sky/mask/status", (SkyMaskClient client) =>
    Results.Ok(new { available = client.IsConfigured }));

app.MapPost("/api/sky/mask", async (
    HttpRequest request, SkyMaskClient client, ILogger<Program> logger,
    CancellationToken cancellationToken) =>
{
    const long maxBytes = 8L * 1024 * 1024;
    if (!client.IsConfigured)
        return Results.Problem(
            title: "AI sky removal not configured",
            detail: "The server needs a Fal API key before AI removal can run.",
            statusCode: StatusCodes.Status503ServiceUnavailable);

    if (!request.HasFormContentType)
        return Results.BadRequest(new { message = "Upload a JPG, PNG or WebP image." });

    try
    {
        var form = await request.ReadFormAsync(cancellationToken);
        var image = form.Files.GetFile("image");
        if (image is null || image.Length == 0 ||
            image.ContentType is not ("image/jpeg" or "image/png" or "image/webp"))
            return Results.BadRequest(new { message = "Choose a valid JPG, PNG or WebP photo." });

        if (image.Length > maxBytes)
            return Results.Problem(title: "Photo too large",
                detail: "Choose a photo no larger than 8 MB for AI sky detection.",
                statusCode: StatusCodes.Status413PayloadTooLarge);

        using var stream = image.OpenReadStream();
        // Do not trust MIME metadata alone.
        var signature = new byte[12];
        if (await stream.ReadAsync(signature.AsMemory(), cancellationToken) < 12)
            return Results.BadRequest(new { message = "The uploaded image is invalid." });
        stream.Position = 0;
        var valid = image.ContentType switch
        {
            "image/png" => signature.AsSpan(0, 8).SequenceEqual(
                new byte[] {137,80,78,71,13,10,26,10}),
            "image/jpeg" => signature[0] == 0xFF && signature[1] == 0xD8 &&
                signature[2] == 0xFF,
            "image/webp" => signature.AsSpan(0, 4).SequenceEqual("RIFF"u8) &&
                signature.AsSpan(8, 4).SequenceEqual("WEBP"u8),
            _ => false,
        };
        if (!valid) return Results.BadRequest(new { message = "The uploaded image is invalid." });

        var skyMask = await client.GetSkyMaskAsync(stream, image.ContentType, cancellationToken);
        request.HttpContext.Response.Headers.CacheControl = "no-store";
        return Results.Bytes(skyMask, contentType: "image/png");
    }
    catch (SkyMaskUnavailableException exception)
    {
        return Results.Problem(title: "Sky detection unavailable",
            detail: exception.Message, statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    catch (HttpRequestException exception)
    {
        // Record only structured network failure classifications; do not
        // log the request, provider response body, uploaded image or API key.
        logger.LogWarning(
            "Fal connectivity failed: {ErrorKind} HTTP {StatusCode}",
            exception.HttpRequestError, exception.StatusCode);
        return Results.Problem(title: "Sky detection network error",
            detail: "The staging API could not connect to Fal. Check the staging container logs.",
            statusCode: StatusCodes.Status503ServiceUnavailable);
    }
    catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested)
    {
        return Results.Problem(title: "Sky detection timeout",
            detail: "The AI service took too long. Please try again.",
            statusCode: StatusCodes.Status504GatewayTimeout);
    }
    catch (InvalidDataException)
    {
        return Results.BadRequest(new { message = "The uploaded image is invalid." });
    }
})
.WithMetadata(new RequestSizeLimitAttribute(9L * 1024 * 1024))
.RequireRateLimiting("sky-mask");

app.Run();

static string NormalizeConfidence(string confidence) =>
    confidence is "High" or "Medium" or "Low" ? confidence : "Unknown";

public sealed record ResolveMomentRequest(
    string Date,
    string? Time,
    bool ExactTimeUnknown,
    string LocationQuery,
    LocationCandidate Location);

public sealed record ResolvedLocation(
    string Query,
    string DisplayName,
    string FormattedAddress,
    double Latitude,
    double Longitude,
    string TimeZoneId,
    string Confidence);

public sealed record ResolvedMomentResponse(
    string Date,
    string? Time,
    bool ExactTimeUnknown,
    ResolvedLocation Location,
    string? LocalDateTime,
    string? UtcDateTime);

public partial class Program;


public sealed record GenerateAstronomyRequest(
    AstronomyMomentInput Moment,
    AstronomySkySettingsInput SkySettings,
    string? FramePresetId = null,
    double? PhotoAspectRatio = null);

public sealed record AstronomyMomentInput(
    string Date,
    string? Time,
    bool ExactTimeUnknown,
    ResolvedLocation? Location,
    string? LocalDateTime,
    string? UtcDateTime);

public sealed record AstronomySkySettingsInput(
    string Background,
    double Brightness,
    bool ShowConstellation,
    string Projection,
    double MagnitudeLimit,
    int MaxStars,
    double MinSeparationMm);
