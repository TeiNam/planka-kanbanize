/*!
 * 위키 화면 유틸 테스트: 본문 크기 검사(JSON 직렬화 포함), 원본 내려받기
 */

import { downloadHtmlBody, isBodyTooLarge } from '../../components/wiki/wiki-utils';

describe('wiki-utils', () => {
  it('isBodyTooLarge counts the JSON-serialized size sent over the socket', () => {
    // 줄바꿈은 원문 1바이트, JSON 에서는 \\n 2바이트
    const newlines = '\n'.repeat(450001);

    expect(new TextEncoder().encode(newlines).length).toBe(450001);
    expect(isBodyTooLarge(newlines)).toBe(true);
    expect(isBodyTooLarge('\n'.repeat(450000))).toBe(false);
    expect(isBodyTooLarge('가'.repeat(300001))).toBe(true);
    expect(isBodyTooLarge('가'.repeat(300000))).toBe(false);
  });

  it('downloadHtmlBody revokes the object URL only after the click is handled', () => {
    jest.useFakeTimers();
    const originalCreate = URL.createObjectURL;
    const originalRevoke = URL.revokeObjectURL;
    URL.createObjectURL = jest.fn(() => 'blob:x');
    URL.revokeObjectURL = jest.fn();
    const click = jest.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});

    try {
      downloadHtmlBody({ title: 'Report', body: '<p>x</p>' });

      expect(click).toHaveBeenCalled();
      expect(URL.revokeObjectURL).not.toHaveBeenCalled();

      jest.runAllTimers();

      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
    } finally {
      click.mockRestore();
      URL.createObjectURL = originalCreate;
      URL.revokeObjectURL = originalRevoke;
      jest.useRealTimers();
    }
  });
});
