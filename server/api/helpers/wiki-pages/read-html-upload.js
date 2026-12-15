/*!
 * Copyright (c) 2024 PLANKA Software GmbH
 * Licensed under the Fair Use License: https://github.com/plankanban/planka/blob/master/LICENSE.md
 */

const fsPromises = require('fs').promises;
const { rimraf } = require('rimraf');

const { MAX_HTML_BYTES, hasForbiddenFileNameChars } = require('../../../utils/wiki-tree');

const HTML_FILENAME_REGEX = /\.html?$/i;

// 임시 파일을 UTF-8 문자열로 읽고 지운다. .html/.htm 이거나 text/html 만 받는다
module.exports = {
  inputs: {
    file: {
      type: 'ref',
      required: true,
    },
  },

  exits: {
    invalidHtmlFile: {},
    invalidFileName: {},
    bodyTooLarge: {},
  },

  async fn(inputs) {
    const { file } = inputs;

    try {
      const isHtml =
        HTML_FILENAME_REGEX.test(file.filename || '') ||
        String(file.type || '')
          .toLowerCase()
          .startsWith('text/html');

      if (!isHtml) {
        throw 'invalidHtmlFile';
      }

      if (hasForbiddenFileNameChars(file.filename)) {
        throw 'invalidFileName';
      }

      if (file.size > MAX_HTML_BYTES) {
        throw 'bodyTooLarge';
      }

      const body = await fsPromises.readFile(file.fd, 'utf8');

      // Postgres text 는 NUL 을 담지 못한다(그대로 두면 500)
      if (body.includes('\u0000')) {
        throw 'invalidHtmlFile';
      }

      return body;
    } finally {
      await rimraf(file.fd);
    }
  },
};
