using System.Net.Http.Json;
using FactoryMind.Api.Endpoints;
using FactoryMind.Api.Routing;
using FactoryMind.Application.Features.Products;
using FactoryMind.IntegrationTests.Infrastructure;
using FactoryMind.Shared.Contracts;

namespace FactoryMind.IntegrationTests.Manufacturing;

[Collection(IntegrationTestCollection.Name)]
public sealed class ProductIntegrationTests(PostgreSqlFixture fixture) : IntegrationTestBase(fixture) {
    [Fact]
    public async Task Product_search_matches_code_or_name_without_returning_another_company_products() {
        await LoginAsync(Client, TestData.CompanyAAdminEmail);
        using var companyBClient = CreateClient();
        await LoginAsync(companyBClient, TestData.CompanyBAdminEmail);

        await CreateProductAsync(Client, "SEARCH-002", "Second Product");
        await CreateProductAsync(Client, "SEARCH-001", "First Product");
        await CreateProductAsync(Client, "OTHER-001", "Search by Name");
        await CreateProductAsync(Client, "UNRELATED", "Unrelated Product");
        await CreateProductAsync(companyBClient, "SEARCH-001", "Private Product");

        using var response = await Client.GetAsync(ApiRoutes.Products.Group + "?search=search");
        response.EnsureSuccessStatusCode();
        var envelope = await response.Content.ReadFromJsonAsync<ApiResponse<List<ProductResponse>>>();
        var products = Assert.IsType<List<ProductResponse>>(envelope?.Data);

        Assert.Equal(new[] { "OTHER-001", "SEARCH-001", "SEARCH-002" }, products.Select(product => product.Code));
        Assert.DoesNotContain(products, product => product.Name == "Private Product");
    }

    private static async Task CreateProductAsync(HttpClient client, string code, string name) {
        using var response = await client.PostAsJsonAsync(ApiRoutes.Products.Group, new ProductRequest(code, name));
        response.EnsureSuccessStatusCode();
    }
}
