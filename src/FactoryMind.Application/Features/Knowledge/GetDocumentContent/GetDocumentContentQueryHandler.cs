using FactoryMind.Application.Common.Identity;
using FactoryMind.Shared.Contracts;
using Mediator;

namespace FactoryMind.Application.Features.Knowledge.GetDocumentContent;

public sealed class GetDocumentContentQueryHandler(
    IDocumentRepository repository,
    IFileStorage fileStorage,
    ICurrentUser currentUser) : IRequestHandler<GetDocumentContentQuery, Result<DocumentContentResponse>> {
    public async ValueTask<Result<DocumentContentResponse>> Handle(
        GetDocumentContentQuery query,
        CancellationToken cancellationToken) {
        var document = await repository.GetByIdAsync(query.DocumentId, currentUser.CompanyId, cancellationToken);
        if (document is null) {
            return Result<DocumentContentResponse>.Failure(DocumentErrors.NotFound);
        }

        try {
            var content = await fileStorage.DownloadAsync(document.Path, cancellationToken);
            return Result<DocumentContentResponse>.Success(new DocumentContentResponse(document.FileName, content));
        } catch (FileStorageException) {
            return Result<DocumentContentResponse>.Failure(DocumentErrors.StorageUnavailable);
        }
    }
}
