/**
 * Seed Function
 * (sails.config.bootstrap)
 *
 * A function that runs just before your Sails app gets lifted.
 * > Need more flexibility?  You can also create a hook.
 *
 * For more information on seeding your app with fake data, check out:
 * https://sailsjs.com/config/bootstrap
 */

const cron = require('node-cron');

module.exports.bootstrap = async () => {
  // 매일 자정(서버 로컬 타임존, TZ 환경변수 기준) 일별 스냅샷 생성 스케줄러 등록.
  // 스냅샷 날짜 라벨(utils/local-date.js)과 동일한 타임존 정책을 쓴다. TZ 미설정 시 UTC.
  cron.schedule('0 0 * * *', async () => {
    try {
      await sails.helpers.metrics.generateDailySnapshot();
    } catch (error) {
      sails.log.error('[cron] 일별 스냅샷 스케줄러 실행 실패:', error.message);
    }
  });

  sails.log.info('[cron] 일별 스냅샷 스케줄러 등록 완료 (매일 00:00, 서버 로컬 타임존)');

  // 테스트에서는 등록하지 않는다(5분 경계에 걸리면 테스트가 넣은 토큰으로 실제 GitHub 를 부르고 테스트 보드를 바꾼다)
  if (sails.config.environment === 'test') {
    return;
  }

  // 5분마다 연결된 보드를 GitHub 저장소와 맞춘다. 토큰(환경변수 GITHUB_SYNC_TOKEN 또는 관리 화면에서 넣은 값)이 없으면 아무것도 하지 않는다.
  cron.schedule('*/5 * * * *', async () => {
    try {
      await sails.helpers.githubSync.syncAll();
    } catch (error) {
      sails.log.error('[cron] GitHub 동기화 실패:', error.message);
    }
  });
};
