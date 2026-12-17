using FactoryMind.Application.Common.Authorization;
using FactoryMind.Application.Features.Knowledge;
using FactoryMind.Application.Features.Knowledge.GetDocumentContent;
using FactoryMind.Application.Features.Knowledge.GetDocuments;
using FactoryMind.Application.Features.Knowledge.QueueDocumentProcessing;
using FactoryMind.Application.Features.Knowledge.ReindexDocuments;
using FactoryMind.Application.Features.Knowledge.UploadDocument;
using FactoryMind.Api.Routing;
using Mediator;
using Microsoft.AspNetCore.Mvc;
using Microsoft.Net.Http.Headers;

namespace FactoryMind.Api.Endpoints;

public static class DocumentEndpoints {
    public static IEndpointRouteBuilder MapDocumentEndpoints(this IEndpointRouteBuilder endpoints) {
        var group = endpoints.MapGroup(ApiRoutes.Documents.Group)
            .RequireAuthorization(AuthorizationPolicies.Authenticated);

        group.MapPost(ApiRoutes.Documents.Root, async (
            [FromForm] UploadDocumentForm form,
            ISender sender,
            CancellationToken cancellationToken) => {
                await using var content = form.File.OpenReadStream();
                var command = new UploadDocumentCommand(
                    form.Title,
                    form.File.FileName,
                    form.File.ContentType,
                    form.File.Length,
                    content);
                return (await sender.Send(command, cancellationToken)).ToHttpResult();
            })
            .DisableAntiforgery()
            .WithMetadata(new RequestSizeLimitAttribute(DocumentUploadConstraints.MaximumRequestSize))
            .WithRequestValidation<UploadDocumentForm>();

        group.MapGet(ApiRoutes.Documents.Root, async (ISender sender, CancellationToken cancellationToken) => {
            return (await sender.Send(new GetDocumentsQuery(), cancellationToken)).ToHttpResult();
        });

        group.MapGet(ApiRoutes.Documents.Content, async (
            Guid documentId,
            HttpResponse response,
            ISender sender,
            CancellationToken cancellationToken) => {
                var result = await sender.Send(new GetDocumentContentQuery(documentId), cancellationToken);
                if (result.IsFailure) {
                    return result.ToHttpResult();
                }

                var document = result.Value!;
                var disposition = new ContentDispositionHeaderValue("inline");
                disposition.SetHttpFileName(document.FileName);
                response.Headers.ContentDisposition = disposition.ToString();
                response.Headers.CacheControl = "private, no-store";
                response.Headers.XContentTypeOptions = "nosniff";
                return Results.File(
                    document.Content,
                    DocumentUploadConstraints.PdfContentType,
                    enableRangeProcessing: true);
            });

        group.MapPost(ApiRoutes.Documents.Process, async (
            Guid documentId,
            ISender sender,
            CancellationToken cancellationToken) => {
                return (await sender.Send(
                    new QueueDocumentProcessingCommand(documentId),
                    cancellationToken)).ToHttpResult();
            });

        group.MapPost(ApiRoutes.Documents.Reindex, async (
            ISender sender,
            CancellationToken cancellationToken) => {
                return (await sender.Send(
                    new ReindexDocumentsCommand(),
                    cancellationToken)).ToHttpResult();
            })
            .RequireAuthorization(AuthorizationPolicies.Manager);

        return endpoints;
    }
}
