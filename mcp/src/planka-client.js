// Planka REST API 최소 클라이언트.
// API 키는 X-Api-Key 헤더로만 보내고 오류 메시지·로그에는 넣지 않는다. 응답에 키가 되돌아오면 가린다.

const REQUEST_TIMEOUT_MS = 15000;
// 연결부터 못 한 오류: 요청이 서버에 닿지 않았다
const NOT_SENT_ERROR_CODES = new Set(['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN']);
export const MAYBE_APPLIED_HINT = 'The request may have been applied; check before retrying.';
const ALLOWED_METHODS = new Set(['GET', 'POST', 'PATCH', 'PUT', 'DELETE']);
// 제어문자·공백·백슬래시·쿼리·조각은 경로에 둘 수 없다(쿼리는 별도 객체로 받는다).
// URL 파서는 끝 공백을 지운 뒤 '..' 를 풀고, 인코딩된 구분자(%2F, %5C)는 경로를 푸는 프록시에서 상위 경로가 된다.
// eslint-disable-next-line no-control-regex
const FORBIDDEN_PATH_CHARS = /[\u0000-\u0020\u007f\\?#]|%2f|%5c/i;

// 게이트웨이 시간 초과(504)나 쓴 뒤의 서버 오류(5xx), 본문만 못 받은 2xx 는 쓰기가 이미 반영됐을 수 있다
const isMaybeApplied = (method, response) =>
  method !== 'GET' && (response.ok || response.status >= 500);

// 서버 메시지가 길어 결과가 잘려도 남도록 안내를 앞에 둔다
const withMaybeAppliedHint = (message, isApplied) =>
  isApplied ? `${MAYBE_APPLIED_HINT} ${message}` : message;

export class PlankaApiError extends Error {
  constructor({ status, code, message, problems }) {
    super(message);

    this.name = 'PlankaApiError';
    this.status = status;
    this.code = code;
    this.problems = problems;
  }
}

// URL 파서는 %2e%2e 도 '..' 로 해석하므로 풀어서 본다. 잘못된 % 인코딩도 거부한다.
const isDotSegment = (segment) => {
  try {
    return ['.', '..'].includes(decodeURIComponent(segment));
  } catch {
    return true;
  }
};

export const assertSafePath = (path) => {
  const isSafe =
    typeof path === 'string' &&
    path.startsWith('/api/') &&
    !FORBIDDEN_PATH_CHARS.test(path) &&
    !path.includes('//') &&
    !path.split('/').some(isDotSegment);

  if (!isSafe) {
    throw new Error(
      `Invalid path: ${JSON.stringify(path)} (must start with /api/ and contain no "..", "//", "\\", "?", "#", spaces, control characters or encoded slashes; pass query parameters separately)`,
    );
  }
};

const buildQueryString = (query = {}) => {
  const entries = Object.entries(query)
    .filter(([, value]) => value !== undefined && value !== null)
    .map(([key, value]) => [key, Array.isArray(value) ? value.join(',') : String(value)]);

  return entries.length > 0 ? `?${new URLSearchParams(entries)}` : '';
};

// 원래 오류의 메시지·원인은 요청 정보를 담을 수 있어 옮기지 않고 코드·이름만 쓴다
const describeNetworkError = (error) => {
  if (error && error.name === 'TimeoutError') {
    return `timeout after ${REQUEST_TIMEOUT_MS}ms`;
  }

  return (error && error.cause && error.cause.code) || (error && error.name) || 'network error';
};

// 빈 본문은 null, JSON 이 아니면 undefined
const parseBody = (text) => {
  if (!text) {
    return null;
  }

  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

// 요청 헤더를 되돌려주는 프록시·게이트웨이가 있어도 키가 도구 결과로 새지 않게 한다.
// 원문의 JSON 이스케이프(\u005f 등)는 키를 숨기므로, 파싱한 값을 다시 직렬화한 글(문자열 값·객체 키가 도구 결과와
// 같은 꼴로 적힌다)에서 가린다. 파싱은 깊이 제한이 없지만 직렬화는 아주 깊게 중첩된 값에서 스택을
// 넘길 수 있다(Node 24 이하는 늘, Node 25 이후도 값 모양에 따라. RangeError 는 요청 쪽에서 알린다).
const redact = (value, secret) => {
  if (!secret || value === undefined || value === null) {
    return value;
  }

  const escapedSecret = JSON.stringify(secret).slice(1, -1);
  return JSON.parse(JSON.stringify(value).split(escapedSecret).join('[REDACTED]'));
};

export const createPlankaClient = ({ baseUrl, apiKey, fetchImpl = fetch }) => {
  const root = baseUrl.replace(/\/+$/, '');

  // signal: 호출한 쪽의 취소. 이미 취소됐으면 보내지 않고, 보내는 중이면 제한 시간과 함께 끊는다.
  const request = async (method, path, { query, body, signal } = {}) => {
    const normalizedMethod = String(method).toUpperCase();

    if (!ALLOWED_METHODS.has(normalizedMethod)) {
      throw new Error(`Invalid method: ${method} (allowed: ${[...ALLOWED_METHODS].join(', ')})`);
    }

    assertSafePath(path);

    const hasBody = body !== undefined;

    // fetch 는 본문 있는 GET 을 TypeError 로만 거부한다
    if (hasBody && normalizedMethod === 'GET') {
      throw new Error('GET requests cannot have a body; pass parameters in "query"');
    }

    if (signal && signal.aborted) {
      throw new Error(`${normalizedMethod} ${path} cancelled; the request was not sent`);
    }

    const timeoutSignal = AbortSignal.timeout(REQUEST_TIMEOUT_MS);
    let response;

    try {
      response = await fetchImpl(`${root}${path}${buildQueryString(query)}`, {
        method: normalizedMethod,
        headers: {
          Accept: 'application/json',
          'X-Api-Key': apiKey,
          ...(hasBody && { 'Content-Type': 'application/json' }),
        },
        body: hasBody ? JSON.stringify(body) : undefined,
        signal: signal ? AbortSignal.any([signal, timeoutSignal]) : timeoutSignal,
        // fetch 는 출처가 바뀌는 리다이렉트에도 X-Api-Key 를 그대로 보낸다. 따라가지 않고 3xx 로 돌려준다.
        redirect: 'manual',
      });
    } catch (error) {
      // 쓰기 요청이 응답 전에 끊겼으면(타임아웃·취소 등) 서버에서는 처리됐을 수 있다
      const isWriteMaybeApplied =
        normalizedMethod !== 'GET' && !NOT_SENT_ERROR_CODES.has(error && error.cause && error.cause.code);
      const reason = signal && signal.aborted ? 'cancelled' : describeNetworkError(error);

      // eslint-disable-next-line preserve-caught-error -- 원인 오류에 요청 정보(API 키 헤더)가 담길 수 있다
      throw new Error(
        `${normalizedMethod} ${path} failed: ${reason}${isWriteMaybeApplied ? `. ${MAYBE_APPLIED_HINT}` : ''}`,
      );
    }

    let text;

    try {
      text = await response.text();
    } catch (error) {
      // 상태는 이미 받았다. 쓰기 요청의 2xx·5xx 면 서버에서는 처리됐을 수 있어 다시 보내기 전에 확인하라고 알린다.
      throw new PlankaApiError({
        status: response.status,
        code: null,
        message: withMaybeAppliedHint(
          `${normalizedMethod} ${path} failed: ${response.status} (reading the response failed: ${describeNetworkError(error)}).`,
          isMaybeApplied(normalizedMethod, response),
        ),
        problems: null,
      });
    }

    let data;

    try {
      data = redact(parseBody(text), apiKey);
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }

      throw new PlankaApiError({
        status: response.status,
        code: null,
        message: withMaybeAppliedHint(
          `${normalizedMethod} ${path}: the ${response.status} response is nested too deeply to read.`,
          isMaybeApplied(normalizedMethod, response),
        ),
        problems: null,
      });
    }

    if (!response.ok) {
      const isRedirect = response.status >= 300 && response.status < 400;
      const message =
        data && typeof data.message === 'string'
          ? data.message
          : `${normalizedMethod} ${path} failed: ${response.status}${isRedirect ? ' (redirects are not followed; check PLANKA_URL)' : ''}`;

      throw new PlankaApiError({
        status: response.status,
        code: (data && data.code) || null,
        message: withMaybeAppliedHint(message, isMaybeApplied(normalizedMethod, response)),
        problems: (data && data.problems) || null,
      });
    }

    // /api/ 아래 엔드포인트는 모두 JSON 을 준다. 웹 페이지 등이 오면 다른 서버를 부른 것이다.
    if (data === undefined) {
      throw new Error(
        withMaybeAppliedHint(
          `${normalizedMethod} ${path}: not a Planka API response (expected JSON; check PLANKA_URL)`,
          isMaybeApplied(normalizedMethod, response),
        ),
      );
    }

    // 빈 본문(204 등)과 JSON null 은 빈 객체로, false·0 같은 값은 그대로 돌려준다
    return data === null ? {} : data;
  };

  return { request };
};
