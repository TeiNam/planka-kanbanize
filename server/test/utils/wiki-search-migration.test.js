/**
 * 위키 의미 검색 스키마: vchord 확장이 없는 PostgreSQL 에서는 아무것도 하지 않는다.
 */

const { expect } = require('chai');

const { ensureSchema } = require('../../db/wiki-search-schema');

// raw() 로 들어온 SQL 을 모으고, 확장 조회에는 준비된 결과를 돌려주는 가짜 knex
const createFakeKnex = ({ isAvailable, hasTable = false, extensionError = null }) => {
  const statements = [];

  const raw = async (sql) => {
    statements.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));

    if (sql.includes('pg_available_extensions')) {
      return { rows: isAvailable ? [{ name: 'vchord' }] : [] };
    }

    if (extensionError && sql.startsWith('CREATE EXTENSION')) {
      throw extensionError;
    }

    return { rows: [] };
  };

  return {
    statements,
    raw,
    // 마이그레이션 안에서는 savepoint 가 된다
    transaction: (fn) => fn({ raw }),
    schema: {
      hasTable: async () => hasTable,
    },
  };
};

describe('db/wiki-search-schema', () => {
  it('does nothing when the vchord extension is not available', async () => {
    const knex = createFakeKnex({ isAvailable: false });

    expect(await ensureSchema(knex)).to.equal(false);
    expect(knex.statements).to.deep.equal(['SELECT name FROM']);
  });

  it('creates the extension, table and indexes when vchord is available', async () => {
    const knex = createFakeKnex({ isAvailable: true });

    expect(await ensureSchema(knex)).to.equal(true);
    expect(knex.statements).to.deep.equal([
      'SELECT name FROM',
      'CREATE EXTENSION IF',
      'CREATE TABLE wiki_page_chunk',
      'CREATE INDEX wiki_page_chunk_project_id_index',
      'CREATE INDEX wiki_page_chunk_embeddings_index',
    ]);
  });

  it('skips when the database user may not create the extension', async () => {
    const knex = createFakeKnex({
      isAvailable: true,
      extensionError: Object.assign(new Error('permission denied to create extension'), {
        code: '42501',
      }),
    });

    expect(await ensureSchema(knex)).to.equal(false);
    expect(knex.statements).to.deep.equal(['SELECT name FROM', 'CREATE EXTENSION IF']);
  });

  it('skips on any other error so the app still boots', async () => {
    const knex = createFakeKnex({
      isAvailable: true,
      extensionError: Object.assign(
        new Error('vchord must be loaded via shared_preload_libraries'),
        {
          code: 'XX000',
        },
      ),
    });

    expect(await ensureSchema(knex)).to.equal(false);
  });

  it('leaves an existing table alone', async () => {
    const knex = createFakeKnex({ isAvailable: true, hasTable: true });

    expect(await ensureSchema(knex)).to.equal(true);
    expect(knex.statements).to.deep.equal(['SELECT name FROM']);
  });
});
