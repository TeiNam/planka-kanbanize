/*!
 * WikiHtmlFrame 단위 테스트
 * HTML 문서는 불투명 출처의 iframe 에서만 그린다: sandbox 값이 정확하고 allow-same-origin 이 없는지 본다.
 */

import React from 'react';
import { render } from '@testing-library/react';

import WikiHtmlFrame from '../../components/wiki/WikiHtmlFrame';

const HTML = '<!doctype html><html><body><script>parent.document.cookie</script>hi</body></html>';

describe('WikiHtmlFrame', () => {
  it('sandbox 값이 정확하고 allow-same-origin 이 없다', () => {
    const { getByTitle } = render(<WikiHtmlFrame html={HTML} title="Report" />);
    const frame = getByTitle('Report');

    expect(frame.tagName).toBe('IFRAME');
    expect(frame.getAttribute('sandbox')).toBe(
      'allow-scripts allow-popups allow-popups-to-escape-sandbox',
    );
    expect(frame.getAttribute('sandbox')).not.toContain('allow-same-origin');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-forms');
    expect(frame.getAttribute('sandbox')).not.toContain('allow-top-navigation');
  });

  it('srcdoc 이 본문 HTML 과 같다', () => {
    const { getByTitle } = render(<WikiHtmlFrame html={HTML} title="Report" />);

    expect(getByTitle('Report').getAttribute('srcdoc')).toBe(HTML);
    expect(getByTitle('Report').getAttribute('src')).toBeNull();
  });
});
