/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';

import api from '../../api';
import selectors from '../../selectors';

const INITIAL_STATE = { revisions: [], usersById: {}, isError: false };

// 수정 기록 목록(최신 순, 본문 없음)은 잠깐 보는 데이터라 ORM 에 넣지 않고 화면이 직접 받는다.
// 판이 바뀔 때마다 다시 받아 머리말의 "마지막 수정" 도 여기서 그린다. 늦게 온 응답은 버린다.
const useWikiRevisions = (pageId, version) => {
  const accessToken = useSelector(selectors.selectAccessToken);
  const [state, setState] = useState(INITIAL_STATE);

  useEffect(() => {
    let isCancelled = false;
    const headers = accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined;

    api
      .getWikiPageRevisions(pageId, headers)
      .then(({ items, included }) => {
        if (isCancelled) {
          return;
        }

        const users = (included && included.users) || [];

        setState({
          revisions: items,
          usersById: Object.fromEntries(users.map((user) => [user.id, user])),
          isError: false,
        });
      })
      .catch(() => {
        if (!isCancelled) {
          setState({ ...INITIAL_STATE, isError: true });
        }
      });

    return () => {
      isCancelled = true;
    };
  }, [pageId, version, accessToken]);

  return state;
};

export default useWikiRevisions;
