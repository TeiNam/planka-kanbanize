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

// 확장이 없으면 false(아무것도 하지 않음), 표가 있거나 만들었으면 true
const ensureSchema = async (knex) => {
  if (!(await isVchordAvailable(knex))) {
    return false;
  }

  if (await knex.schema.hasTable(TABLE_NAME)) {
    return true;
  }

  await knex.raw('CREATE EXTENSION IF NOT EXISTS vchord CASCADE');

  await knex.raw(`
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

  await knex.raw(`CREATE INDEX ${TABLE_NAME}_project_id_index ON ${TABLE_NAME} (project_id)`);

  await knex.raw(
    `CREATE INDEX ${TABLE_NAME}_embeddings_index ON ${TABLE_NAME} USING vchordrq (embeddings vector_maxsim_ops)`,
  );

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
