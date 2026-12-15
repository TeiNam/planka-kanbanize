// Planka MCP 도구. 자주 쓰는 흐름은 짧은 전용 도구로, 나머지 모든 REST 동작은 목록 + 범용 요청으로 덮는다.
// 도구가 내는 문구(설명·오류)는 모델이 읽으므로 영어로 쓴다.

import { z } from 'zod';

import { filterEndpoints } from './endpoints.js';
import { MAYBE_APPLIED_HINT, PlankaApiError } from './planka-client.js';

// Planka 위치 간격. 빈 리스트의 첫 카드 자리이고, 겹치는 위치는 서버가 다시 매긴다.
const POSITION_GAP = 65536;
const GITHUB_POLL_INTERVAL_MS = 1000;
// 도구 결과 상한(문자). 보드 전체 같은 큰 응답이 모델 문맥을 덮지 않게 한다.
const MAX_RESULT_CHARS = 100000;
// 서버(schedule-card-sync)와 같은 규칙: 이 오류만 카드 → 이슈 반영을 멈추지 않는다
const NON_BLOCKING_SYNC_ERRORS = ['linkedUserUnavailable'];

// Planka id 는 숫자 문자열(bigint). 경로 조각으로 쓰이므로 숫자만 받는다.
const id = (description) =>
  z.string().regex(/^\d+$/, 'must be a numeric Planka id').describe(description);

const READ_ONLY = { readOnlyHint: true };
// 새로 만들기만 하는 도구
const WRITE = { readOnlyHint: false, destructiveHint: false };
// 있는 값을 덮어쓰거나 지울 수 있는 도구
const DESTRUCTIVE = { readOnlyHint: false, destructiveHint: true };

const toTextResult = (text) => ({ content: [{ type: 'text', text }] });

// 이모지 같은 서로게이트 쌍은 반으로 가르지 않는다
const truncate = (text, describeCut) => {
  if (text.length <= MAX_RESULT_CHARS) {
    return text;
  }

  const sliced = text.slice(0, MAX_RESULT_CHARS);
  const kept = /[\uD800-\uDBFF]$/.test(sliced) ? sliced.slice(0, -1) : sliced;

  return `${kept}\n…[truncated: ${describeCut(kept.length, text.length)}]`;
};

// 잘라도 요청은 이미 끝났다. 쓰기 요청을 실패로 알고 다시 보내지 않게 성공했다고 밝힌다.
const truncateResult = (text) =>
  truncate(
    text,
    (kept, total) =>
      `the output above is cut off at ${kept} of ${total} characters and is not valid JSON. The request itself succeeded; read less with a narrower endpoint or query.`,
  );

// 들여쓰기 직렬화는 아주 깊게 중첩된 값에서 스택을 넘긴다(V8). 그때는 들여쓰기 없이 직렬화한다.
const toJson = (value) => {
  try {
    return JSON.stringify(value, null, 2);
  } catch (error) {
    if (error instanceof RangeError) {
      return JSON.stringify(value);
    }

    throw error;
  }
};

const toErrorResult = (error) => {
  const text =
    error instanceof PlankaApiError
      ? toJson({
          error: error.message,
          status: error.status,
          code: error.code,
          problems: error.problems,
        })
      : error.message;
  // 잘못된 입력(긴 경로 등)을 되돌려주는 오류도 결과 상한을 넘지 않게 한다
  const cut = truncate(
    text,
    (kept, total) => `error message cut off at ${kept} of ${total} characters`,
  );

  return { ...toTextResult(cut), isError: true };
};

// 실패는 모델이 읽고 고칠 수 있는 오류 결과로 돌려준다(MCP 프로세스는 계속 산다).
// 호출이 취소되면(extra.signal) 진행 중인 요청을 끊고 아직 보내지 않은 쓰기는 보내지 않는다.
const handle = (fn) => async (args, extra) => {
  try {
    const result = await fn(args, extra && extra.signal);
    return toTextResult(
      truncateResult(typeof result === 'string' ? result : toJson(result)),
    );
  } catch (error) {
    return toErrorResult(error);
  }
};

// 번호가 없으면 링크를 만들 수 없다(/issues/null)
const presentGithubIssue = (githubIssue) =>
  githubIssue && Number.isInteger(githubIssue.number)
    ? {
        repository: githubIssue.repository,
        number: githubIssue.number,
        state: githubIssue.state,
        url: `https://github.com/${githubIssue.repository}/issues/${githubIssue.number}`,
      }
    : null;

const presentCard = (card) => ({
  id: card.id,
  name: card.name,
  listId: card.listId,
  dueDate: card.dueDate ?? null,
  githubIssue: card.githubIssue
    ? {
        number: card.githubIssue.number,
        state: card.githubIssue.state,
        pending: card.githubIssue.pending,
      }
    : null,
});

const presentBoard = ({ item, included = {} }) => ({
  board: {
    id: item.id,
    projectId: item.projectId,
    name: item.name,
    githubRepository: item.githubRepository ?? null,
    githubSyncedAt: item.githubSyncedAt ?? null,
    githubSyncError: item.githubSyncError ?? null,
  },
  lists: (included.lists || []).map((list) => ({
    id: list.id,
    name: list.name,
    type: list.type,
    position: list.position,
    parentListId: list.parentListId ?? null,
  })),
  cards: (included.cards || []).map(presentCard),
  labels: (included.labels || []).map(({ id: labelId, name, color }) => ({
    id: labelId,
    name,
    color,
  })),
});

const presentProjects = ({ items, included = {} }) => ({
  projects: items.map((project) => ({
    id: project.id,
    name: project.name,
    boards: (included.boards || [])
      .filter(({ projectId }) => projectId === project.id)
      .map((board) => ({
        id: board.id,
        name: board.name,
        githubRepository: board.githubRepository ?? null,
      })),
  })),
});

const omitUndefined = (values) =>
  Object.fromEntries(Object.entries(values).filter(([, value]) => value !== undefined));

export const registerTools = (server, { client, catalog, sleep, now = Date.now, githubWaitMs }) => {
  // 쓰기 결과(item). 2xx 인데 item 이나 그 id 가 없거나 비었으면(프록시가 본문을 버린 경우 등) 이미 반영됐을 수 있어
  // 다시 보내지 않게 알린다. Planka id 는 숫자 문자열이라 문자열이 아닌 값도 id 가 없는 것으로 본다.
  const requestItem = async (method, path, options) => {
    const { item } = await client.request(method, path, options);

    if (!item || typeof item.id !== 'string' || !item.id.trim()) {
      throw new Error(`${MAYBE_APPLIED_HINT} ${method} ${path}: the response has no item id.`);
    }

    return item;
  };
  // 화면과 같은 규칙: 맨 위 카드 위치의 절반, 빈 리스트면 간격 하나
  const getTopPosition = async (listId, excludedCardId, signal) => {
    const { included = {} } = await client.request('GET', `/api/lists/${listId}`, { signal });
    const top = (included.cards || [])
      .filter(({ id: cardId, position }) => cardId !== excludedCardId && Number.isFinite(position))
      .reduce((min, { position }) => Math.min(min, position), Infinity);

    return Number.isFinite(top) ? top / 2 : POSITION_GAP;
  };

  // 보드가 저장소에 연결돼 있고 그 프로젝트에 GitHub 토큰이 있을 때만 이슈가 생긴다. 그런 보드면 보드, 아니면 null.
  const getGithubLinkedBoard = async (boardId, signal) => {
    const { item: board, included = {} } = await client.request('GET', `/api/boards/${boardId}`, {
      signal,
    });
    const [project] = included.projects || [];

    return board.githubRepository && project && project.isGithubSyncTokenSet ? board : null;
  };

  // 이슈는 카드 생성 응답 뒤에 서버가 따로 만들므로 번호가 저장될 때까지 카드를 다시 읽는다.
  // 앞선 보드 확인이 늦었으면 이미 만들어졌을 수 있어 기다리기 전에 먼저 읽는다.
  const waitForGithubIssue = async (cardId, { deadline, signal }) => {
    for (;;) {
      // eslint-disable-next-line no-await-in-loop
      const { item } = await client.request('GET', `/api/cards/${cardId}`, { signal });

      if (item.githubIssue && Number.isInteger(item.githubIssue.number)) {
        return item.githubIssue;
      }

      if (now() >= deadline) {
        return null;
      }

      // eslint-disable-next-line no-await-in-loop
      await sleep(Math.min(GITHUB_POLL_INTERVAL_MS, deadline - now()));
    }
  };

  server.registerTool(
    'planka_list_projects',
    {
      title: 'List projects',
      description: 'List the Planka projects visible to the API key user, with their boards.',
      // 인자가 없어도 스키마를 둬야 SDK 가 (args, extra) 로 불러 취소 신호를 받는다
      inputSchema: {},
      annotations: READ_ONLY,
    },
    handle(async (args, signal) =>
      presentProjects(await client.request('GET', '/api/projects', { signal })),
    ),
  );

  server.registerTool(
    'planka_get_board',
    {
      title: 'Get board',
      description:
        'Summarize a board: linked GitHub repository and sync error (githubSyncError, null when healthy), lists (id, name, type: backlog/task/closed/discard/archive/trash), cards (id, name, list, due date, GitHub issue number/state) and labels.',
      inputSchema: { boardId: id('Board id') },
      annotations: READ_ONLY,
    },
    handle(async ({ boardId }, signal) =>
      presentBoard(await client.request('GET', `/api/boards/${boardId}`, { signal })),
    ),
  );

  server.registerTool(
    'planka_create_card',
    {
      title: 'Create card',
      description:
        'Create a card at the top of a list. If the board is linked to GitHub, waits up to 15 seconds for the GitHub issue and returns its repository and number. To complete the card when a PR merges, write "Closes <owner>/<repo>#<number>" with the returned repository in the PR description (a bare "#<number>" refers to the PR\'s own repository).',
      inputSchema: {
        listId: id('List id (see planka_get_board)'),
        name: z.string().min(1).describe('Card title'),
        description: z.string().optional().describe('Card description (Markdown)'),
        type: z.enum(['project', 'story']).default('project').describe('Card type'),
        waitForGithubIssue: z
          .boolean()
          .default(true)
          .describe('Wait for the GitHub issue number when the board is linked'),
      },
      annotations: WRITE,
    },
    handle(async ({ listId, name, description, type, waitForGithubIssue: shouldWait }, signal) => {
      const position = await getTopPosition(listId, undefined, signal);
      const card = await requestItem('POST', `/api/lists/${listId}/cards`, {
        body: omitUndefined({ type, name, description, position }),
        signal,
      });

      if (!shouldWait) {
        return { card: presentCard(card), githubIssue: presentGithubIssue(card.githubIssue) };
      }

      const lateNote = `GitHub issue not created yet; read the card later with planka_request GET /api/cards/${card.id}.`;
      // 보드 확인부터 이슈 대기까지 githubWaitMs 안에 끝낸다. 마감이 되면 진행 중인 조회도 끊는다.
      const deadline = now() + githubWaitMs;
      const deadlineSignal = AbortSignal.timeout(githubWaitMs);
      const readSignal = signal ? AbortSignal.any([signal, deadlineSignal]) : deadlineSignal;

      // 카드는 이미 만들어졌다. 여기서 오류를 내면 에이전트가 다시 만들어 카드·이슈가 겹친다.
      try {
        const board = await getGithubLinkedBoard(card.boardId, readSignal);

        if (!board) {
          return { card: presentCard(card), githubIssue: presentGithubIssue(card.githubIssue) };
        }

        // 서버가 이 보드의 카드 반영을 멈췄다. 기다려도 이슈가 생기지 않으므로 바로 이유를 알린다.
        if (board.githubSyncError && !NON_BLOCKING_SYNC_ERRORS.includes(board.githubSyncError)) {
          return {
            card: presentCard(card),
            githubIssue: null,
            note: `GitHub sync is paused for this board (githubSyncError: ${board.githubSyncError}), so this card has no GitHub issue yet. A Planka project manager must resolve the error, e.g. replace a rejected token in Project settings > GitHub (see planka_get_board).`,
          };
        }

        const githubIssue = await waitForGithubIssue(card.id, { deadline, signal: readSignal });

        return {
          card: presentCard({ ...card, githubIssue }),
          githubIssue: presentGithubIssue(githubIssue),
          ...(!githubIssue && { note: lateNote }),
        };
      } catch (error) {
        if (deadlineSignal.aborted) {
          return { card: presentCard(card), githubIssue: null, note: lateNote };
        }

        return {
          card: presentCard(card),
          githubIssue: null,
          note: `Card created, but checking its GitHub issue failed (${error.message}). Do not create it again; read it later with planka_request GET /api/cards/${card.id}.`,
        };
      }
    }),
  );

  server.registerTool(
    'planka_update_card',
    {
      title: 'Update or move card',
      description:
        'Update a card or move it to another list on the same board (listId). Moving without a position puts it at the top. Moving to a closed list completes it and closes the linked GitHub issue, unless GitHub sync is paused for the board (githubSyncError in planka_get_board).',
      inputSchema: {
        cardId: id('Card id'),
        name: z.string().min(1).optional(),
        description: z.string().nullable().optional().describe('Markdown, null to clear'),
        listId: id('Target list id on the same board').optional(),
        position: z.number().min(0).optional(),
        dueDate: z.string().nullable().optional().describe('ISO 8601 date-time, null to clear'),
      },
      annotations: DESTRUCTIVE,
    },
    handle(async ({ cardId, listId, position, ...rest }, signal) => {
      const body = omitUndefined({
        ...rest,
        listId,
        position:
          listId !== undefined && position === undefined
            ? await getTopPosition(listId, cardId, signal)
            : position,
      });

      if (Object.keys(body).length === 0) {
        throw new Error(
          'Nothing to update: pass at least one of name, description, listId, position, dueDate.',
        );
      }

      const item = await requestItem('PATCH', `/api/cards/${cardId}`, { body, signal });
      return { card: presentCard(item) };
    }),
  );

  server.registerTool(
    'planka_add_comment',
    {
      title: 'Add comment',
      description: 'Add a comment to a card (Markdown).',
      inputSchema: { cardId: id('Card id'), text: z.string().min(1) },
      annotations: WRITE,
    },
    handle(async ({ cardId, text }, signal) => {
      const item = await requestItem('POST', `/api/cards/${cardId}/comments`, {
        body: { text },
        signal,
      });

      return { comment: { id: item.id, cardId: item.cardId, text: item.text } };
    }),
  );

  server.registerTool(
    'planka_list_endpoints',
    {
      title: 'List REST endpoints',
      description:
        'List the Planka REST endpoints (method, path, summary, controller action) to call with planka_request, except internal /api/_internal/ endpoints. Filter with a case-insensitive query such as "card", "label" or "POST /api/boards".',
      inputSchema: { query: z.string().optional().describe('Filter text') },
      annotations: READ_ONLY,
    },
    handle(async ({ query }) => {
      if (!catalog) {
        throw new Error(
          'Endpoint catalog unavailable: run the MCP server from the Planka repository (it reads server/config/routes.js).',
        );
      }

      return filterEndpoints(catalog, query)
        .map(
          ({ method, path, action, summary }) =>
            `${method} ${path} — ${summary || '(no summary)'} (${action})`,
        )
        .join('\n');
    }),
  );

  server.registerTool(
    'planka_request',
    {
      title: 'Call any REST endpoint',
      description:
        'Call any Planka REST endpoint listed by planka_list_endpoints, as the API key user. Replace :params in the path with ids; pass query parameters in "query", not in the path. Can create, change or delete data.',
      inputSchema: {
        method: z.enum(['GET', 'POST', 'PATCH', 'PUT', 'DELETE']),
        path: z.string().describe('Path starting with /api/, e.g. /api/cards/123'),
        query: z
          .record(
            z.string(),
            z.union([
              z.string(),
              z.number(),
              z.boolean(),
              z.array(z.union([z.string(), z.number()])),
            ]),
          )
          .optional(),
        body: z.record(z.string(), z.unknown()).optional().describe('JSON body'),
      },
      annotations: DESTRUCTIVE,
    },
    handle(async ({ method, path, query, body }, signal) =>
      client.request(method, path, { query, body, signal }),
    ),
  );
};
