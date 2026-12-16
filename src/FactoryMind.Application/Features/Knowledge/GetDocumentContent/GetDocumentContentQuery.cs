using FactoryMind.Application.Common.Authorization;
using FactoryMind.Shared.Contracts;
using Mediator;

namespace FactoryMind.Application.Features.Knowledge.GetDocumentContent;

public sealed record GetDocumentContentQuery(Guid DocumentId)
    : IRequest<Result<DocumentContentResponse>>, IAuthorizedRequest {
    public string Policy => AuthorizationPolicies.Authenticated;
}
