using System.Net;
using System.Net.Http.Headers;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json;
using FactoryMind.Api.Routing;
using FactoryMind.Application.Features.Knowledge;
using FactoryMind.Domain.Knowledge;
using FactoryMind.Infrastructure.Persistence;
using FactoryMind.IntegrationTests.Infrastructure;
using FactoryMind.Shared.Contracts;
using Microsoft.Extensions.DependencyInjection;

namespace FactoryMind.IntegrationTests.Knowledge;

[Collection(IntegrationTestCollection.Name)]
public sealed class DocumentContentIntegrationTests(PostgreSqlFixture fixture)
    : IntegrationTestBase(fixture) {
    private static readonly byte[] PdfBytes = Encoding.ASCII.GetBytes("%PDF-1.7\nOriginal uploaded content\n%%EOF");

    [Fact]
    public async Task Content_requires_authentication() {
        using var response = await Client.GetAsync(ContentRoute(Guid.NewGuid()));

        Assert.Equal(HttpStatusCode.Unauthorized, response.StatusCode);
    }

    [Theory]
    [InlineData(TestData.CompanyAAdminEmail)]
    [InlineData(TestData.CompanyAUserEmail)]
    public async Task Same_company_can_view_original_bytes_before_processing(string email) {
        await LoginAsync(Client, TestData.CompanyAAdminEmail);
        var document = await UploadAsync();
        await LoginAsync(Client, email);

        using var response = await Client.GetAsync(ContentRoute(document.Id));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(DocumentUploadConstraints.PdfContentType, response.Content.Headers.ContentType?.MediaType);
        Assert.Equal("inline", response.Content.Headers.ContentDisposition?.DispositionType);
        Assert.Equal(document.FileName, response.Content.Headers.ContentDisposition?.FileNameStar);
        Assert.True(response.Headers.CacheControl?.NoStore);
        Assert.True(response.Headers.CacheControl?.Private);
        Assert.Equal("nosniff", Assert.Single(response.Headers.GetValues("X-Content-Type-Options")));
        Assert.Equal(PdfBytes, await response.Content.ReadAsByteArrayAsync());
        Assert.Equal(DocumentStatuses.Uploaded, document.Status);
    }

    [Fact]
    public async Task Foreign_and_missing_documents_both_return_not_found() {
        await LoginAsync(Client, TestData.CompanyAAdminEmail);
        var document = await UploadAsync();
        await LoginAsync(Client, TestData.CompanyBAdminEmail);

        using var foreign = await Client.GetAsync(ContentRoute(document.Id));
        using var missing = await Client.GetAsync(ContentRoute(Guid.NewGuid()));

        Assert.Equal(HttpStatusCode.NotFound, foreign.StatusCode);
        Assert.Equal(HttpStatusCode.NotFound, missing.StatusCode);
        using var foreignProblem = JsonDocument.Parse(await foreign.Content.ReadAsStringAsync());
        using var missingProblem = JsonDocument.Parse(await missing.Content.ReadAsStringAsync());
        foreach (var field in new[] { "status", "code", "detail" }) {
            Assert.Equal(
                missingProblem.RootElement.GetProperty(field).ToString(),
                foreignProblem.RootElement.GetProperty(field).ToString());
        }
        Assert.DoesNotContain("companies/", await foreign.Content.ReadAsStringAsync(), StringComparison.Ordinal);
    }

    [Fact]
    public async Task Content_supports_byte_ranges() {
        await LoginAsync(Client, TestData.CompanyAUserEmail);
        var document = await UploadAsync();
        using var request = new HttpRequestMessage(HttpMethod.Get, ContentRoute(document.Id));
        request.Headers.Range = new RangeHeaderValue(0, 4);

        using var response = await Client.SendAsync(request);

        Assert.Equal(HttpStatusCode.PartialContent, response.StatusCode);
        Assert.Equal("%PDF-", await response.Content.ReadAsStringAsync());
        Assert.Equal(0, response.Content.Headers.ContentRange?.From);
        Assert.Equal(4, response.Content.Headers.ContentRange?.To);
        Assert.Equal(PdfBytes.Length, response.Content.Headers.ContentRange?.Length);
    }

    [Fact]
    public async Task Failed_processing_does_not_prevent_viewing_the_original_file() {
        await LoginAsync(Client, TestData.CompanyAAdminEmail);
        var document = await UploadAsync();
        await using (var scope = ApiFactory.Services.CreateAsyncScope()) {
            var db = scope.ServiceProvider.GetRequiredService<FactoryMindDbContext>();
            var stored = await db.Documents.FindAsync(document.Id);
            stored!.Status = DocumentStatuses.Failed;
            await db.SaveChangesAsync();
        }

        using var response = await Client.GetAsync(ContentRoute(document.Id));

        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        Assert.Equal(PdfBytes, await response.Content.ReadAsByteArrayAsync());
    }

    [Fact]
    public async Task Unavailable_object_returns_controlled_storage_error() {
        await LoginAsync(Client, TestData.CompanyAUserEmail);
        var document = new KnowledgeDocument {
            CompanyId = TestData.CompanyAId,
            UploadedByUserId = Guid.Parse("10000000-0000-0000-0000-000000000102"),
            Title = "Unavailable PDF",
            FileName = "missing.pdf",
            ContentType = DocumentUploadConstraints.PdfContentType,
            Path = "private-storage-path-that-must-not-leak",
            Size = 42
        };
        await using (var scope = ApiFactory.Services.CreateAsyncScope()) {
            var db = scope.ServiceProvider.GetRequiredService<FactoryMindDbContext>();
            db.Documents.Add(document);
            await db.SaveChangesAsync();
        }

        using var response = await Client.GetAsync(ContentRoute(document.Id));

        Assert.Equal(HttpStatusCode.ServiceUnavailable, response.StatusCode);
        var body = await response.Content.ReadAsStringAsync();
        Assert.Contains(DocumentErrors.StorageUnavailable.Code, body, StringComparison.Ordinal);
        Assert.DoesNotContain(document.Path, body, StringComparison.Ordinal);
        Assert.DoesNotContain("Test object", body, StringComparison.Ordinal);
    }

    private async Task<DocumentResponse> UploadAsync() {
        using var form = new MultipartFormDataContent();
        using var file = new ByteArrayContent(PdfBytes);
        file.Headers.ContentType = new MediaTypeHeaderValue(DocumentUploadConstraints.PdfContentType);
        form.Add(file, "file", "SOP nhà máy.pdf");
        using var response = await Client.PostAsync(ApiRoutes.Documents.Group, form);
        response.EnsureSuccessStatusCode();
        var envelope = await response.Content.ReadFromJsonAsync<ApiResponse<DocumentResponse>>();
        return envelope!.Data!;
    }

    private static string ContentRoute(Guid documentId) =>
        ApiRoutes.Documents.Group + ApiRoutes.Documents.Content.Replace("{documentId:guid}", documentId.ToString());
}
