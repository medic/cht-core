const http = require('http');
const { PassThrough } = require('stream');
const { expect } = require('chai');
const express = require('express');
const sinon = require('sinon');
const audit = require('@medic/audit');
const logger = require('@medic/logger');
const { sendJsonResponse } = require('../../src/proxy-response');

describe('Proxy response', () => {
  describe('sendJsonResponse', () => {
    let server;
    let respondWith;
    let interceptResponse;

    const request = () => new Promise((resolve, reject) => {
      const options = { port: server.address().port, headers: { accept: 'application/json' } };
      const req = http.get(options, res => {
        let body = '';
        res.on('data', data => body += data);
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body }));
      });
      req.setTimeout(1000, () => req.destroy(new Error('the request was left hanging')));
      req.on('error', reject);
    });

    beforeEach(async () => {
      interceptResponse = undefined;
      sinon.stub(audit, 'expressCallback');
      sinon.stub(logger, 'error');
      const app = express();
      app.use((req, res) => {
        const proxyRes = new PassThrough();
        Object.assign(proxyRes, { statusCode: respondWith.status, headers: respondWith.headers });
        res.interceptResponse = interceptResponse;
        sendJsonResponse(proxyRes, req, res);
        proxyRes.end(respondWith.body);
      });
      server = app.listen(0);
      await new Promise(resolve => server.on('listening', resolve));
    });

    afterEach(async () => {
      sinon.restore();
      await new Promise(resolve => server.close(resolve));
    });

    it('should forward the status, headers and body of a JSON response', async () => {
      const body = JSON.stringify({ ok: true, id: 'a', rev: '1-b' });
      respondWith = {
        status: 201,
        headers: { 'content-type': 'application/json', 'content-length': `${body.length}`, etag: '"1-b"' },
        body,
      };

      const response = await request();

      expect(response.status).to.equal(201);
      expect(response.headers.etag).to.equal('"1-b"');
      expect(JSON.parse(response.body)).to.deep.equal({ ok: true, id: 'a', rev: '1-b' });
      expect(audit.expressCallback.callCount).to.equal(1);
    });

    it('should respond with the intercepted body', async () => {
      respondWith = { status: 201, headers: {}, body: '[{"ok":true,"id":"a"}]' };
      interceptResponse = (req, res, body) => [...body, { id: 'b', error: 'forbidden' }];

      const response = await request();

      expect(JSON.parse(response.body)).to.deep.equal([{ ok: true, id: 'a' }, { id: 'b', error: 'forbidden' }]);
    });

    [
      { name: 'an HTML page', body: `<html><body>${'Bad Gateway '.repeat(50)}</body></html>` },
      { name: 'truncated JSON', body: '{"ok":true,"id":' },
      { name: 'an empty body', body: '' },
    ].forEach(({ name, body }) => {
      it(`should respond with a server error when CouchDB returns ${name}`, async () => {
        respondWith = {
          status: 200,
          headers: { 'content-type': 'text/html', 'content-length': `${body.length}` },
          body,
        };

        const response = await request();

        expect(response.status).to.equal(500);
        expect(response.headers['content-type']).to.include('application/json');
        expect(JSON.parse(response.body)).to.deep.equal({ code: 500, error: 'Server error' });
        expect(audit.expressCallback.callCount).to.equal(0);
        expect(logger.error.args[0][0]).to.include('Invalid JSON in the CouchDB response');
      });
    });
  });
});
