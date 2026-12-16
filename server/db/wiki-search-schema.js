/**
 * 위키 의미 검색 스키마(wiki_page_chunk). VectorChord(vchord) 확장이 있는 PostgreSQL 에서만 만든다.
 * 마이그레이션과 재색인 스크립트가 함께 쓴다 — 나중에 vchord 이미지로 바꾼 경우 재색인이 표를 만든다.
 */

const TABLE_NAME = 'wiki_page_chunk';
const DIMS = 128;

const isVchordAvailable = async (knex) => {
  const { rows } = await knex.raw("SELECT name FROM pg_available_extensions WHERE name = 'vchord'");

  return rows.length > 0;
};

const createSchema = async (trx) => {
  await trx.raw('CREATE EXTENSION IF NOT EXISTS vchord CASCADE');

  await trx.raw(`
    CREATE TABLE ${TABLE_NAME} (
      id bigint PRIMARY KEY DEFAULT next_id(),
      wiki_page_id bigint NOT NULL REFERENCES wiki_page (id) ON DELETE CASCADE,
      project_id bigint NOT NULL,
      page_version integer NOT NULL,
      chunk_index integer NOT NULL,
      heading text,
      content text NOT NULL,
      content_hash text NOT NULL,
      model text NOT NULL,
      embeddings vector(${DIMS})[] NOT NULL,
      created_at timestamp with time zone,
      updated_at timestamp with time zone,
      UNIQUE (wiki_page_id, chunk_index)
    )
  `);

  await trx.raw(`CREATE INDEX ${TABLE_NAME}_project_id_index ON ${TABLE_NAME} (project_id)`);

  await trx.raw(
    `CREATE INDEX ${TABLE_NAME}_embeddings_index ON ${TABLE_NAME} USING vchordrq (embeddings vector_maxsim_ops)`,
  );
};

// 확장이 없거나 만들 수 없으면 false(검색만 꺼지고 앱은 뜬다), 표가 있거나 만들었으면 true
const ensureSchema = async (knex) => {
  if (!(await isVchordAvailable(knex))) {
    return false;
  }

  if (await knex.schema.hasTable(TABLE_NAME)) {
    return true;
  }

  try {
    // 마이그레이션 트랜잭션 안에서는 savepoint 라 실패해도 바깥 트랜잭션이 살아 있다
    await knex.transaction(createSchema);
  } catch (error) {
    // 권한 없음(42501), shared_preload_libraries 미설정 등 — 의미 검색만 끈다
    console.warn(`wiki semantic search is disabled: ${error.message}`); // eslint-disable-line no-console

    return false;
  }

  return true;
};

// 확장은 다른 곳에서 쓸 수 있으니 남긴다
const dropSchema = (knex) => knex.schema.dropTableIfExists(TABLE_NAME);

module.exports = {
  TABLE_NAME,
  DIMS,
  ensureSchema,
  dropSchema,
};
