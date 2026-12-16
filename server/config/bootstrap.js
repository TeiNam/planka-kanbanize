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

let isWikiSearchSyncRunning = false;

// 임베더가 죽어 있던 사이 놓친 위키 색인을 맞춘다. 앞 실행이 길어지면 겹치지 않게 건너뛴다
const syncStaleWikiPages = async () => {
  if (isWikiSearchSyncRunning) {
    return;
  }

  isWikiSearchSyncRunning = true;

  try {
    const summary = await sails.helpers.wikiSearch.syncStale();

    if (summary && summary.targetCount > 0) {
      sails.log.info(
        `[cron] 위키 색인 ${summary.targetCount}개 맞춤(실패 ${summary.failedCount}개)`,
      );
    }
  } catch (error) {
    // 임베더가 아직 죽어 있으면 다음 주기에 다시 본다
    if (error.code !== 'embedderUnavailable') {
      sails.log.error('[cron] 위키 색인 맞추기 실패:', error.message);
    }
  } finally {
    isWikiSearchSyncRunning = false;
  }
};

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

  // 테스트에서는 등록하지 않는다(5분 경계에 걸리면 테스트가 넣은 토큰으로 실제 GitHub 를 부르고 테스트 보드를 바꾼다.
  // 위키 색인도 테스트가 띄운 가짜 임베더 결과를 바꾼다)
  if (sails.config.environment === 'test') {
    return;
  }

  // 5분마다 연결된 보드를 GitHub 저장소와 맞춘다. 토큰이 없는 프로젝트(프로젝트 설정 → GitHub)의 보드는 건너뛴다.
  cron.schedule('*/5 * * * *', async () => {
    try {
      await sails.helpers.githubSync.syncAll();
    } catch (error) {
      sails.log.error('[cron] GitHub 동기화 실패:', error.message);
    }
  });

  cron.schedule('*/10 * * * *', syncStaleWikiPages);
};
