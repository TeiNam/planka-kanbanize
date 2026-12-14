/**
 * 보드를 GitHub 저장소에 연결한다. 토큰이 그 저장소에 접근할 수 있는지 먼저 확인한다.
 * 설계: .kiro/specs/github-issue-sync/design.md 5장 "연결과 해제"
 */

const { isValidRepository } = require('../../../utils/github-sync');
const { GithubApiError } = require('../../../utils/github-client');

module.exports = {
  inputs: {
    board: {
      type: 'ref',
      required: true,
    },
    repository: {
      type: 'string',
      required: true,
    },
    isPublicConfirmed: {
      type: 'boolean',
      defaultsTo: false,
    },
    actorUser: {
      type: 'ref',
      required: true,
    },
    client: {
      type: 'ref',
      required: true,
    },
    request: {
      type: 'ref',
    },
  },

  exits: {
    invalidRepository: {},
    repositoryNotAccessible: {},
    issuesDisabled: {},
    publicRepositoryNotConfirmed: {},
  },

  async fn(inputs) {
    const repository = inputs.repository.trim();

    // 입력값은 api.github.com 경로 조각으로만 쓰이므로 형식부터 막는다
    if (!isValidRepository(repository)) {
      throw 'invalidRepository';
    }

    let githubRepository;

    try {
      githubRepository = await inputs.client.getRepository(repository);
    } catch (error) {
      if (error instanceof GithubApiError) {
        throw 'repositoryNotAccessible';
      }

      throw error;
    }

    if (!githubRepository.has_issues) {
      throw 'issuesDisabled';
    }

    // 에이전트가 찾은 취약점·로그가 카드 설명으로 들어가면 누구나 보게 되므로 공개 저장소는 동의가 있어야 한다
    if (!githubRepository.private && !inputs.isPublicConfirmed) {
      throw 'publicRepositoryNotConfirmed';
    }

    const board = await Board.qm.updateOne(inputs.board.id, {
      githubRepository: githubRepository.full_name,
      githubLinkedAt: new Date().toISOString(),
      githubLinkedByUserId: inputs.actorUser.id,
      githubSyncedAt: null,
    });

    if (board) {
      sails.sockets.broadcast(
        `board:${board.id}`,
        'boardUpdate',
        {
          item: board,
        },
        inputs.request,
      );
    }

    return board;
  },
};
