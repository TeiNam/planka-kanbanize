// MCP 패키지 lint 설정. 서버·클라이언트와 따로 돌고(루트 npm run lint 가 함께 부른다) 문법 오류·미사용 변수 같은 버그만 잡는다.
// 형식은 Prettier(print-width 100, 작은따옴표, trailing comma) 로 맞춘다.

import js from '@eslint/js';
import globals from 'globals';

export default [
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    // 요청을 차례로 보내야 하는 곳만 주석으로 풀어 쓴다(서버 airbnb 설정과 같은 규칙)
    rules: { 'no-await-in-loop': 'error' },
  },
];
